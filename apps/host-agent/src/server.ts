import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { join } from "node:path";
import cors from "cors";
import express, { type Request, type Response } from "express";
import { WebSocketServer, type WebSocket } from "ws";
import { RemoteError, type DeviceInfo } from "@android-remote/core";
import { AdbClient } from "./adb.js";
import { AuditLog } from "./audit.js";
import type { HostConfig } from "./config.js";
import { DeviceClient } from "./device-client.js";
import { discoverDevices, findDevice } from "./discovery.js";
import { nodeRunner } from "./exec.js";
import { GmtoolClient } from "./gmtool.js";
import {
  actorFrom,
  asyncHandler,
  leaseTokenFrom,
  ownerFrom,
  requireConfirm,
  sendError,
} from "./http-util.js";
import { LeaseStore } from "./leases.js";
import { ScrcpyStreamer, type ScrcpyPacket } from "./scrcpy-stream.js";

type LiveStream = {
  close: () => Promise<void>;
};

function requireToken(config: HostConfig) {
  return (req: Request, res: Response, next: () => void) => {
    if (!config.token) {
      next();
      return;
    }
    const header = req.header("authorization") ?? "";
    const query = typeof req.query.token === "string" ? req.query.token : "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (bearer === config.token || query === config.token) {
      next();
      return;
    }
    res.status(401).json({
      error: { code: "unauthenticated", message: "Missing or invalid token" },
    });
  };
}

export async function createHostAgent(config: HostConfig) {
  const runner = nodeRunner;
  const adb = new AdbClient(runner, config.adbPath);
  const gmtool = new GmtoolClient(runner, config.gmtoolPath);
  const devicesApi = new DeviceClient(adb);
  const leases = new LeaseStore(config.leaseTtlMs);
  const audit = new AuditLog();
  const streamer = new ScrcpyStreamer(
    adb,
    config.adbPath,
    config.scrcpyServerPath,
  );
  const streams = new Map<string, LiveStream>();

  let cache: { at: number; devices: DeviceInfo[] } = { at: 0, devices: [] };

  async function listDevices(force = false): Promise<DeviceInfo[]> {
    if (!force && Date.now() - cache.at < 1500) {
      return cache.devices;
    }
    const devices = await discoverDevices(adb, gmtool);
    cache = { at: Date.now(), devices };
    return devices;
  }

  async function resolveDevice(id: string): Promise<DeviceInfo> {
    const devices = await listDevices();
    const found =
      findDevice(devices, id) ?? findDevice(await listDevices(true), id);
    if (!found) {
      throw new RemoteError("device_not_found", `No device matches ${id}`, 404);
    }
    return found;
  }

  const app = express();
  app.use(cors());
  app.use((req, res, next) => {
    if (req.path === "/mcp" || req.path.startsWith("/mcp/")) {
      next();
      return;
    }
    express.json({ limit: "20mb" })(req, res, next);
  });
  app.use("/api", requireToken(config));

  app.get(
    "/api/health",
    asyncHandler(async (_req, res) => {
      res.json({
        ok: true,
        scrcpy: streamer.available(),
        gmtool: config.gmtoolPath,
        adb: config.adbPath,
      });
    }),
  );

  app.get(
    "/api/devices",
    asyncHandler(async (_req, res) => {
      const devices = await listDevices(true);
      res.json({ devices, leases: leases.snapshot() });
    }),
  );

  app.get(
    "/api/devices/:id",
    asyncHandler(async (req, res) => {
      res.json({ device: await resolveDevice(String(req.params.id)) });
    }),
  );

  app.post(
    "/api/devices/:id/lease",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      const lease = leases.acquire(
        device.id,
        ownerFrom(req),
        actorFrom(req),
        Boolean(req.body?.force),
      );
      audit.record({
        actor: actorFrom(req),
        owner: ownerFrom(req),
        deviceId: device.id,
        action: "lease",
        detail: req.body?.force ? "force" : "acquire",
        ok: true,
      });
      res.json({ lease });
    }),
  );

  app.post(
    "/api/devices/:id/lease/heartbeat",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      const lease = leases.heartbeat(device.id, leaseTokenFrom(req) ?? "");
      res.json({ lease });
    }),
  );

  app.delete(
    "/api/devices/:id/lease",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      leases.release(device.id, leaseTokenFrom(req) ?? "");
      res.json({ ok: true });
    }),
  );

  function control(
    action: string,
    handler: (device: DeviceInfo, req: Request) => Promise<unknown>,
  ) {
    return asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      leases.require(device.id, leaseTokenFrom(req));
      const result = await audit.wrap(
        actorFrom(req),
        ownerFrom(req),
        device.id,
        action,
        JSON.stringify(req.body ?? {}),
        () => handler(device, req),
      );
      res.json(result ?? { ok: true });
    });
  }

  app.post(
    "/api/devices/:id/tap",
    control("tap", async (device, req) => {
      await devicesApi.tap(device, Number(req.body.x), Number(req.body.y));
      return { ok: true };
    }),
  );

  app.post(
    "/api/devices/:id/swipe",
    control("swipe", async (device, req) => {
      await devicesApi.swipe(
        device,
        Number(req.body.x1),
        Number(req.body.y1),
        Number(req.body.x2),
        Number(req.body.y2),
        Number(req.body.durationMs ?? 300),
      );
      return { ok: true };
    }),
  );

  app.post(
    "/api/devices/:id/text",
    control("text", async (device, req) => {
      await devicesApi.text(device, String(req.body.text ?? ""));
      return { ok: true };
    }),
  );

  app.post(
    "/api/devices/:id/keyevent",
    control("keyevent", async (device, req) => {
      await devicesApi.keyevent(device, String(req.body.key ?? ""));
      return { ok: true };
    }),
  );

  app.get(
    "/api/devices/:id/screenshot",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      const png = await devicesApi.screenshot(device);
      res.setHeader("content-type", "image/png");
      res.send(png);
    }),
  );

  app.get(
    "/api/devices/:id/ui",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      res.json({ nodes: await devicesApi.uiDump(device) });
    }),
  );

  app.post(
    "/api/devices/:id/ui-find-tap",
    control("ui-find-tap", async (device, req) => {
      return devicesApi.uiFindTap(device, {
        text: req.body.text,
        contentDesc: req.body.contentDesc,
        resourceId: req.body.resourceId,
      });
    }),
  );

  app.get(
    "/api/devices/:id/apps",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      res.json({ packages: await devicesApi.listPackages(device) });
    }),
  );

  app.post(
    "/api/devices/:id/install",
    control("install", async (device, req) => {
      requireConfirm(req.body);
      return {
        output: await devicesApi.installApk(
          device,
          String(req.body.apkPath ?? ""),
        ),
      };
    }),
  );

  app.post(
    "/api/devices/:id/uninstall",
    control("uninstall", async (device, req) => {
      requireConfirm(req.body);
      return {
        output: await devicesApi.uninstall(
          device,
          String(req.body.packageName ?? ""),
        ),
      };
    }),
  );

  app.post(
    "/api/devices/:id/launch",
    control("launch", async (device, req) => {
      requireConfirm(req.body);
      return {
        output: await devicesApi.launch(
          device,
          String(req.body.packageName ?? ""),
        ),
      };
    }),
  );

  app.post(
    "/api/devices/:id/push",
    control("push", async (device, req) => {
      await devicesApi.push(
        device,
        String(req.body.localPath ?? ""),
        String(req.body.remotePath ?? ""),
      );
      return { ok: true };
    }),
  );

  app.post(
    "/api/devices/:id/pull",
    control("pull", async (device, req) => {
      await devicesApi.pull(
        device,
        String(req.body.remotePath ?? ""),
        String(req.body.localPath ?? ""),
      );
      return { ok: true };
    }),
  );

  app.get(
    "/api/devices/:id/logcat",
    asyncHandler(async (req, res) => {
      const device = await resolveDevice(String(req.params.id));
      const lines = Number(req.query.lines ?? 200);
      res.type("text/plain").send(await devicesApi.logcat(device, lines));
    }),
  );

  app.get(
    "/api/audit",
    asyncHandler(async (_req, res) => {
      res.json({ entries: audit.list() });
    }),
  );

  app.get(
    "/api/genymotion/status",
    asyncHandler(async (_req, res) => {
      res.json({
        doctor: await gmtool.doctor(),
        instances: await gmtool.list(),
      });
    }),
  );

  app.get(
    "/api/genymotion/hwprofiles",
    asyncHandler(async (_req, res) => {
      res.json(await gmtool.hwprofiles());
    }),
  );

  app.get(
    "/api/genymotion/osimages",
    asyncHandler(async (_req, res) => {
      res.json(await gmtool.osimages());
    }),
  );

  app.post(
    "/api/genymotion/:id/start",
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const result = await audit.wrap(
        actorFrom(req),
        ownerFrom(req),
        id,
        "genymotion_start",
        id,
        () => gmtool.start(id),
      );
      cache.at = 0;
      res.json(result);
    }),
  );

  app.post(
    "/api/genymotion/:id/stop",
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const result = await audit.wrap(
        actorFrom(req),
        ownerFrom(req),
        id,
        "genymotion_stop",
        id,
        () => gmtool.stop(id),
      );
      cache.at = 0;
      res.json(result);
    }),
  );

  app.post(
    "/api/genymotion/:id/wait",
    asyncHandler(async (req, res) => {
      res.json(await gmtool.wait(String(req.params.id)));
    }),
  );

  app.post(
    "/api/genymotion/:id/delete",
    asyncHandler(async (req, res) => {
      requireConfirm(req.body);
      const id = String(req.params.id);
      const result = await audit.wrap(
        actorFrom(req),
        ownerFrom(req),
        id,
        "genymotion_delete",
        id,
        () => gmtool.delete(id),
      );
      cache.at = 0;
      res.json(result);
    }),
  );

  app.post(
    "/api/genymotion/:id/factoryreset",
    asyncHandler(async (req, res) => {
      requireConfirm(req.body);
      res.json(await gmtool.factoryReset(String(req.params.id)));
    }),
  );

  app.post(
    "/api/genymotion/create",
    asyncHandler(async (req, res) => {
      requireConfirm(req.body);
      const result = await gmtool.create(
        String(req.body.name ?? ""),
        String(req.body.profile ?? ""),
      );
      cache.at = 0;
      res.json(result);
    }),
  );

  if (existsSync(config.webDist)) {
    app.use(express.static(config.webDist));
    app.use((req, res, next) => {
      if (
        req.path.startsWith("/api") ||
        req.path.startsWith("/ws") ||
        req.path.startsWith("/mcp")
      ) {
        next();
        return;
      }
      res.sendFile(join(config.webDist, "index.html"));
    });
  } else {
    app.get("/", (_req, res) => {
      res
        .type("text/plain")
        .send(
          "Android Remote host agent is running. Build the web UI with bun run web:build.",
        );
    });
  }

  const server = createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? "localhost"}`,
    );
    if (!url.pathname.startsWith("/ws/devices/")) {
      socket.destroy();
      return;
    }
    if (config.token) {
      const token = url.searchParams.get("token") ?? "";
      if (token !== config.token) {
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws: WebSocket, req) => {
    const url = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? "localhost"}`,
    );
    const id = decodeURIComponent(url.pathname.replace("/ws/devices/", ""));
    void attachSocket(ws, id);
  });

  async function attachSocket(ws: WebSocket, id: string) {
    let sessionClose: (() => Promise<void>) | null = null;
    const sendJson = (payload: unknown) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };
    try {
      const device = await resolveDevice(id);
      sendJson({ type: "hello", device, scrcpy: streamer.available() });
      if (device.serial && device.state === "device" && streamer.available()) {
        const existing = streams.get(device.id);
        if (existing) {
          await existing.close();
          streams.delete(device.id);
        }
        const session = await streamer.start(
          device.serial,
          (packet: ScrcpyPacket) => {
            if (ws.readyState !== ws.OPEN) {
              return;
            }
            if (packet.kind === "session") {
              sendJson({
                type: "session",
                width: packet.width,
                height: packet.height,
              });
              return;
            }
            const header = Buffer.alloc(2);
            header[0] = packet.kind === "config" ? 1 : 2;
            header[1] = packet.kind === "frame" && packet.keyframe ? 1 : 0;
            ws.send(Buffer.concat([header, packet.data]));
          },
          (error) => sendJson({ type: "error", message: error.message }),
        );
        sessionClose = session.close;
        streams.set(device.id, session);
        sendJson({ type: "stream", mode: "scrcpy" });
      } else {
        sendJson({ type: "stream", mode: "screenshot" });
      }
    } catch (error) {
      sendJson({
        type: "error",
        message: error instanceof Error ? error.message : "stream failed",
      });
    }

    ws.on("message", (raw) => {
      void (async () => {
        try {
          const msg = JSON.parse(String(raw)) as {
            type: string;
            leaseToken?: string;
            x?: number;
            y?: number;
            x1?: number;
            y1?: number;
            x2?: number;
            y2?: number;
            durationMs?: number;
            text?: string;
            key?: string;
          };
          const device = await resolveDevice(id);
          if (msg.type === "screenshot") {
            const png = await devicesApi.screenshot(device);
            sendJson({ type: "screenshot", png: png.toString("base64") });
            return;
          }
          leases.require(device.id, msg.leaseToken);
          if (msg.type === "tap") {
            await devicesApi.tap(device, Number(msg.x), Number(msg.y));
          } else if (msg.type === "swipe") {
            await devicesApi.swipe(
              device,
              Number(msg.x1),
              Number(msg.y1),
              Number(msg.x2),
              Number(msg.y2),
              Number(msg.durationMs ?? 300),
            );
          } else if (msg.type === "text") {
            await devicesApi.text(device, String(msg.text ?? ""));
          } else if (msg.type === "keyevent") {
            await devicesApi.keyevent(device, String(msg.key ?? ""));
          }
        } catch (error) {
          sendJson({
            type: "error",
            message: error instanceof Error ? error.message : "control failed",
          });
        }
      })();
    });

    ws.on("close", () => {
      void sessionClose?.();
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: () => void) => {
    sendError(res, error);
  });

  return { app, server, listDevices, config };
}
