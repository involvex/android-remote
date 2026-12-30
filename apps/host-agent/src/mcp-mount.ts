import type { Express } from "express";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import type { HostConfig } from "./config.js";
import { createAndroidRemoteMcp } from "./mcp-tools.js";
import { RemoteApi } from "./remote-api.js";

export async function mountMcp(
  app: Express,
  config: HostConfig,
): Promise<void> {
  const api = new RemoteApi({
    baseUrl: `http://${config.host}:${config.port}`,
    token: config.token,
    actor: "mcp",
    owner: "mcp",
  });
  const handler = createMcpHandler(() => createAndroidRemoteMcp(api));
  const node = toNodeHandler(handler);
  app.all("/mcp", (req, res) => {
    void node(req, res);
  });
}
