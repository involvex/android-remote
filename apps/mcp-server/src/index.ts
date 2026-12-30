import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { apiFromEnv } from "./api.js";
import { createAndroidRemoteMcp } from "./tools.js";

const api = apiFromEnv();
void serveStdio(() => createAndroidRemoteMcp(api));
console.error("android-remote MCP server running on stdio");
