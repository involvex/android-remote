import express from "express";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { apiFromEnv } from "./api.js";
import { createAndroidRemoteMcp } from "./tools.js";

const api = apiFromEnv();
const handler = createMcpHandler(() => createAndroidRemoteMcp(api));
const node = toNodeHandler(handler);
const app = express();
app.all("/mcp", (req, res) => {
  void node(req, res);
});
const port = Number(process.env.MCP_HTTP_PORT ?? "8766");
app.listen(port, "0.0.0.0", () => {
  console.error(`android-remote MCP HTTP listening on ${port}`);
});
