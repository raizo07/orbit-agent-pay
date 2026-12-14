import { getConfig, getSetupState } from "../core/config.js";
import { OrbitStore } from "../core/store.js";
import { createApp } from "./app.js";

async function main() {
  const config = getConfig();
  const store = await OrbitStore.open(config);
  const app = await createApp(config, store);
  const setup = getSetupState(config);
  app.listen(config.port, () => {
    console.log(`\n  ORBIT API · ${config.publicUrl}`);
    console.log(`  network ${config.networkId} · agent ${setup.agentAddress ?? "not configured"}`);
    console.log(`  x402 facilitator ${config.x402FacilitatorUrl}`);
    if (!setup.hasAgentKey) console.log("  ⚠ Run `pnpm setup:testnet` to create a funded agent wallet.\n");
    else console.log("  ready\n");
  });
}

main().catch((error) => {
  console.error("[orbit] failed to start:", error);
  process.exit(1);
});
