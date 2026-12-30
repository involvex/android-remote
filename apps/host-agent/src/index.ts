import { loadConfig } from "./config.js";
import { createHostAgent } from "./server.js";
import { mountMcp } from "./mcp-mount.js";

async function main() {
  const config = loadConfig();
  const { app, server } = await createHostAgent(config);
  await mountMcp(app, config);
  server.listen(config.port, config.host, () => {
    console.error(
      `Android Remote host agent http://${config.host}:${config.port}  (web, REST, MCP /mcp)`,
    );
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
