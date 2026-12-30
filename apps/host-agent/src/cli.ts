import { loadConfig } from "./config.js";
import { AdbClient } from "./adb.js";
import { discoverDevices } from "./discovery.js";
import { nodeRunner } from "./exec.js";
import { GmtoolClient } from "./gmtool.js";

async function main() {
  const config = loadConfig();
  const devices = await discoverDevices(
    new AdbClient(nodeRunner, config.adbPath),
    new GmtoolClient(nodeRunner, config.gmtoolPath),
  );
  process.stdout.write(`${JSON.stringify({ devices }, null, 2)}\n`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
