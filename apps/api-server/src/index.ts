import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import httpProxy from "http-proxy";

const hostAgent =
  process.env.HOST_AGENT_URL ?? "http://host.docker.internal:8765";
const token = process.env.ANDROID_REMOTE_TOKEN ?? "";
const port = Number(process.env.API_PORT ?? "8080");
const webDist = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "web",
  "dist",
);

const proxy = httpProxy.createProxyServer({
  target: hostAgent,
  ws: true,
  changeOrigin: true,
});

proxy.on("error", (error, _req, res) => {
  const message = error instanceof Error ? error.message : "proxy error";
  if ("writeHead" in res) {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(
      JSON.stringify({ error: { code: "host_agent_unreachable", message } }),
    );
  }
});

const app = express();
app.use(cors());

app.use((req, res, next) => {
  if (!token) {
    next();
    return;
  }
  if (req.path === "/healthz") {
    next();
    return;
  }
  const header = req.header("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7) : "";
  const query = typeof req.query.token === "string" ? req.query.token : "";
  if (bearer === token || query === token) {
    next();
    return;
  }
  res.status(401).json({
    error: { code: "unauthenticated", message: "Missing or invalid token" },
  });
});

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, hostAgent });
});

app.use((req, res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/mcp")) {
    proxy.web(req, res);
    return;
  }
  next();
});

if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.use((req, res, next) => {
    if (
      req.path.startsWith("/api") ||
      req.path.startsWith("/mcp") ||
      req.path.startsWith("/ws") ||
      req.path === "/healthz"
    ) {
      next();
      return;
    }
    res.sendFile(join(webDist, "index.html"));
  });
}

const server = createServer(app);
server.on("upgrade", (req, socket, head) => {
  proxy.ws(req, socket, head);
});

server.listen(port, "0.0.0.0", () => {
  console.error(
    `android-remote api-server http://0.0.0.0:${port} -> ${hostAgent}`,
  );
});
