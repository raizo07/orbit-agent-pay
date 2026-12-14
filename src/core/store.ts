import fs from "node:fs";
import path from "node:path";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import type { AppConfig } from "./config.js";
import { defaultAssetLimits, hostOfUrl, makeDefaultPolicy, spentTodayByAsset } from "./policy.js";
import type { Merchant, PaymentRecord, Policy } from "./types.js";

type StoreData = {
  version: 1;
  createdAt: string;
  policy: Policy;
  payments: PaymentRecord[];
};

type StoreMode = "file" | "blob" | "memory";

type RemoteState = { data: StoreData; etag: string };

const MAX_REMOTE_ATTEMPTS = 6;

/**
 * Durable JSON store with three backends:
 *
 * - local file (`data/orbit.json`) for development and the long-running server
 * - Vercel Blob (`orbit/state.json`, private) on Vercel
 * - ephemeral memory fallback when Vercel is detected without Blob configured
 *
 * In Blob mode every mutation does a read-modify-write guarded by the blob's
 * ETag. A conflicting concurrent write is retried against the latest state,
 * so payments are not lost and a policy save cannot overwrite fresh receipts.
 * Reads (`refresh`) are explicit and called by the API before serving state.
 */
export class OrbitStore {
  private data: StoreData;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly mode: StoreMode;
  private readonly file?: string;
  private readonly blobPath?: string;

  private constructor(data: StoreData, mode: StoreMode, file?: string, blobPath?: string) {
    this.data = data;
    this.mode = mode;
    this.file = file;
    this.blobPath = blobPath;
  }

  static async open(config: AppConfig): Promise<OrbitStore> {
    const forced = process.env.ORBIT_STORE?.trim().toLowerCase();
    const blobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
    const useBlob = forced === "blob" || (forced !== "file" && forced !== "memory" && blobConfigured);
    const useMemory = forced === "memory" || (!useBlob && Boolean(process.env.VERCEL));

    if (useBlob) {
      const blobPath = process.env.ORBIT_BLOB_PATH || "orbit/state.json";
      const store = new OrbitStore(initialData(config), "blob", undefined, blobPath);
      const remote = await store.readBlob();
      if (remote) {
        store.data = remote.data;
      } else {
        try {
          await put(blobPath, JSON.stringify(store.data, null, 2), {
            access: "private",
            addRandomSuffix: false,
            allowOverwrite: false,
            contentType: "application/json",
            cacheControlMaxAge: 60,
          });
        } catch (error) {
          // Another cold start may have created the state between our GET and PUT.
          const again = await store.readBlob();
          if (!again) throw error;
          store.data = again.data;
        }
      }
      console.log(`[orbit] state store: Vercel Blob (${blobPath})`);
      return store;
    }

    if (useMemory) {
      console.warn("[orbit] Vercel detected without Blob storage; using an ephemeral in-memory store.");
      return new OrbitStore(initialData(config), "memory");
    }

    fs.mkdirSync(config.dataDir, { recursive: true });
    const file = path.join(config.dataDir, "orbit.json");
    let data: StoreData;
    if (fs.existsSync(file)) {
      data = JSON.parse(fs.readFileSync(file, "utf8")) as StoreData;
    } else {
      data = initialData(config);
    }
    const store = new OrbitStore(data, "file", file);
    if (!fs.existsSync(file)) await store.persistFile();
    return store;
  }

  static freshPolicy(config: AppConfig): Policy {
    const merchants: Merchant[] = [];
    if (config.payTo) {
      merchants.push({
        id: "mer_orbit",
        label: "Orbit testnet endpoints",
        host: hostOfUrl(config.publicUrl),
        payTo: config.payTo,
        createdAt: new Date().toISOString(),
      });
    }
    return makeDefaultPolicy(merchants, defaultAssetLimits(config.network));
  }

  get policy(): Policy {
    return this.data.policy;
  }

  get payments(): PaymentRecord[] {
    return this.data.payments;
  }

  get backend(): StoreMode {
    return this.mode;
  }

  spentToday(now = new Date()): Record<string, string> {
    return spentTodayByAsset(this.data.payments, now);
  }

  /** Pull the latest committed state. File/memory stores are process-local and do nothing. */
  async refresh(): Promise<void> {
    if (this.mode !== "blob") return;
    await this.enqueue(async () => {
      const remote = await this.readBlob();
      if (!remote) throw new Error("Orbit state blob is missing. Set ORBIT_BLOB_PATH or recreate the store.");
      this.data = remote.data;
    });
  }

  async replacePolicy(policy: Policy): Promise<Policy> {
    const next: Policy = { ...policy, version: 1, updatedAt: new Date().toISOString() };
    return this.mutate((data) => {
      data.policy = next;
      return data.policy;
    });
  }

  async resetPolicy(config: AppConfig): Promise<Policy> {
    return this.replacePolicy(OrbitStore.freshPolicy(config));
  }

  async addPayment(record: PaymentRecord): Promise<PaymentRecord> {
    return this.mutate((data) => {
      if (!data.payments.some((payment) => payment.id === record.id)) {
        data.payments.unshift(record);
        data.payments = data.payments.slice(0, 300);
      }
      return data.payments.find((payment) => payment.id === record.id) ?? record;
    });
  }

  private async mutate<T>(fn: (data: StoreData) => T): Promise<T> {
    if (this.mode === "blob") {
      return this.enqueue(async () => {
        for (let attempt = 0; attempt < MAX_REMOTE_ATTEMPTS; attempt++) {
          const remote = await this.readBlob();
          if (!remote) throw new Error("Orbit state blob is missing. Set ORBIT_BLOB_PATH or recreate the store.");
          // Always mutate a fresh copy of the latest committed blob.
          const draft = structuredClone(remote.data);
          const result = fn(draft);
          try {
            await put(this.blobPath!, JSON.stringify(draft, null, 2), {
              access: "private",
              addRandomSuffix: false,
              contentType: "application/json",
              cacheControlMaxAge: 60,
              // Passing ifMatch implies allowOverwrite and fails if another writer won.
              ifMatch: remote.etag,
              allowOverwrite: true,
            });
            this.data = draft;
            return result;
          } catch (error) {
            if (error instanceof BlobPreconditionFailedError) {
              await sleep(35 + Math.floor(Math.random() * 90));
              continue;
            }
            throw error;
          }
        }
        throw new Error("Could not commit the Orbit store update after retries (contention).");
      });
    }

    return this.enqueue(async () => {
      const result = fn(this.data);
      if (this.mode === "file") await this.persistFile();
      return result;
    });
  }

  private async readBlob(): Promise<RemoteState | null> {
    const result = await get(this.blobPath!, { access: "private", useCache: false });
    if (!result) return null;
    if (result.statusCode !== 200 || !result.stream) throw new Error("Could not read the Orbit state blob.");
    const text = await new Response(result.stream).text();
    // `get()` returns a weak ETag (`W/"..."`) while the conditional write API
    // expects the strong form returned by `head()`/`put()`. Strip the weak
    // prefix so Blob's optimistic-concurrency check matches the actual blob.
    return { data: JSON.parse(text) as StoreData, etag: result.blob.etag.replace(/^W\//, "") };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async persistFile(): Promise<void> {
    if (!this.file) return;
    const serialized = JSON.stringify(this.data, null, 2);
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, serialized, "utf8");
    await fs.promises.rename(tmp, this.file);
  }
}

function initialData(config: AppConfig): StoreData {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    policy: OrbitStore.freshPolicy(config),
    payments: [],
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
