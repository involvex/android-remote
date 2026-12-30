import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import { RemoteError } from "@android-remote/core";
import type { AdbClient } from "./adb.js";

const SERVER_VERSION = "4.1";
const DEVICE_JAR = "/data/local/tmp/scrcpy-server.jar";

export type ScrcpyPacket =
  | { kind: "session"; width: number; height: number }
  | { kind: "config"; data: Buffer }
  | { kind: "frame"; keyframe: boolean; pts: bigint; data: Buffer };

export type ScrcpySession = {
  serial: string;
  port: number;
  close: () => Promise<void>;
};

function readExact(socket: net.Socket, size: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let got = 0;
    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      got += chunk.length;
      if (got >= size) {
        socket.off("data", onData);
        socket.off("error", onError);
        socket.off("close", onClose);
        const all = Buffer.concat(chunks);
        if (all.length > size) {
          socket.unshift(all.subarray(size));
        }
        resolve(all.subarray(0, size));
      }
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error("scrcpy socket closed"));
    };
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("close", onClose);
    };
    socket.on("data", onData);
    socket.on("error", onError);
    socket.on("close", onClose);
  });
}

async function connectWithRetry(
  port: number,
  attempts = 50,
): Promise<net.Socket> {
  let last: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const socket = await new Promise<net.Socket>((resolve, reject) => {
        const sock = net.connect({ host: "127.0.0.1", port }, () =>
          resolve(sock),
        );
        sock.once("error", reject);
      });
      socket.setNoDelay(true);
      return socket;
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw last instanceof Error
    ? last
    : new Error("Could not connect to scrcpy tunnel");
}

export class ScrcpyStreamer {
  private nextPort = 27183;

  constructor(
    private readonly adb: AdbClient,
    private readonly adbPath: string,
    private readonly serverPath: string,
  ) {}

  available(): boolean {
    return existsSync(this.serverPath);
  }

  async start(
    serial: string,
    onPacket: (packet: ScrcpyPacket) => void,
    onError: (error: Error) => void,
  ): Promise<ScrcpySession> {
    if (!this.available()) {
      throw new RemoteError(
        "scrcpy_missing",
        "scrcpy-server is not installed",
        503,
        "Run bun run setup:scrcpy",
      );
    }
    const scid = Math.floor(Math.random() * 0x7fffffff);
    const scidHex = scid.toString(16).padStart(8, "0");
    const port = this.nextPort;
    this.nextPort = this.nextPort >= 27283 ? 27183 : this.nextPort + 1;
    const local = `tcp:${port}`;
    const remote = `localabstract:scrcpy_${scidHex}`;

    await this.adb.push(serial, this.serverPath, DEVICE_JAR);
    await this.adb.forward(serial, local, remote);

    const child: ChildProcess = spawn(
      this.adbPath,
      [
        "-s",
        serial,
        "shell",
        `CLASSPATH=${DEVICE_JAR}`,
        "app_process",
        "/",
        "com.genymobile.scrcpy.Server",
        SERVER_VERSION,
        `scid=${scidHex}`,
        "tunnel_forward=true",
        "audio=false",
        "control=false",
        "max_size=1280",
        "log_level=error",
      ],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );

    let socket: net.Socket | null = null;
    let closed = false;

    const close = async () => {
      if (closed) {
        return;
      }
      closed = true;
      socket?.destroy();
      child.kill();
      await this.adb.forwardRemove(serial, local);
    };

    try {
      socket = await connectWithRetry(port);
      await readExact(socket, 1);
      await readExact(socket, 64);
      const codec = await readExact(socket, 4);
      if (
        codec.toString("ascii") !== "h264" &&
        codec.readUInt32BE(0) !== 0x68323634
      ) {
        // accept either ascii or big-endian codec id
      }

      const pump = async () => {
        if (!socket) {
          return;
        }
        while (!closed) {
          const header = await readExact(socket, 12);
          const msb = header[0] ?? 0;
          if (msb & 0x80) {
            const width = header.readUInt32BE(4);
            const height = header.readUInt32BE(8);
            onPacket({ kind: "session", width, height });
            continue;
          }
          const config = Boolean(header[0]! & 0x40);
          const keyframe = Boolean(header[0]! & 0x20);
          const pts = header.readBigUInt64BE(0) & 0x1fffffffffffffffn;
          const size = header.readUInt32BE(8);
          const data = await readExact(socket, size);
          if (config) {
            onPacket({ kind: "config", data });
          } else {
            onPacket({ kind: "frame", keyframe, pts, data });
          }
        }
      };

      void pump().catch((error: unknown) => {
        if (!closed) {
          onError(error instanceof Error ? error : new Error(String(error)));
        }
      });
    } catch (error) {
      await close();
      throw error;
    }

    child.on("exit", () => {
      if (!closed) {
        onError(new Error("scrcpy server exited"));
      }
    });

    return { serial, port, close };
  }
}
