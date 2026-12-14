import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config";
import { defaultAssetLimits, hostOfUrl, makeDefaultPolicy, spentTodayByAsset } from "./policy";
import type { Merchant, PaymentRecord, Policy } from "./types";

type StoreData = {
  version: 1;
  createdAt: string;
  policy: Policy;
  payments: PaymentRecord[];
};

/**
 * A deliberately small, durable JSON store. One Node process owns the file;
 * writes are serialized through a promise queue and committed with rename so a
 * crash cannot leave a half-written ledger.
 */
export class OrbitStore {
  private data: StoreData;
  private queue: Promise<void> = Promise.resolve();
  private readonly file: string;

  private constructor(data: StoreData, file: string) {
    this.data = data;
    this.file = file;
  }

  static async open(config: AppConfig): Promise<OrbitStore> {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const file = path.join(config.dataDir, "orbit.json");
    let data: StoreData;
    if (fs.existsSync(file)) {
      data = JSON.parse(fs.readFileSync(file, "utf8")) as StoreData;
    } else {
      data = {
        version: 1,
        createdAt: new Date().toISOString(),
        policy: OrbitStore.freshPolicy(config),
        payments: [],
      };
    }
    const store = new OrbitStore(data, file);
    if (!fs.existsSync(file)) await store.persist();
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

  spentToday(now = new Date()): Record<string, string> {
    return spentTodayByAsset(this.data.payments, now);
  }

  async replacePolicy(policy: Policy): Promise<Policy> {
    const next: Policy = { ...policy, version: 1, updatedAt: new Date().toISOString() };
    this.data.policy = next;
    await this.persist();
    return next;
  }

  async resetPolicy(config: AppConfig): Promise<Policy> {
    return this.replacePolicy(OrbitStore.freshPolicy(config));
  }

  async addPayment(record: PaymentRecord): Promise<PaymentRecord> {
    this.data.payments.unshift(record);
    this.data.payments = this.data.payments.slice(0, 300);
    await this.persist();
    return record;
  }

  private async persist(): Promise<void> {
    const serialized = JSON.stringify(this.data, null, 2);
    const run = async () => {
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmp, serialized, "utf8");
      await fs.promises.rename(tmp, this.file);
    };
    this.queue = this.queue.then(run, run);
    await this.queue;
  }
}
