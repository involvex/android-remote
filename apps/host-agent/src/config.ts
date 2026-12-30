import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export type HostConfig = {
  adbPath: string;
  gmtoolPath: string;
  genymotionDir: string;
  scrcpyServerPath: string;
  host: string;
  port: number;
  token: string;
  leaseTtlMs: number;
  webDist: string;
};

function firstExisting(paths: string[], fallback: string): string {
  for (const path of paths) {
    if (path && existsSync(path)) {
      return path;
    }
  }
  return fallback;
}

export function loadConfig(): HostConfig {
  const genymotionDir =
    process.env.GENYMOTION_DIR ?? "C:\\Program Files\\Genymobile\\Genymotion";
  return {
    adbPath: process.env.ADB_PATH ?? "adb",
    gmtoolPath: firstExisting(
      [process.env.GMTOOL_PATH ?? "", join(genymotionDir, "gmtool.exe")],
      process.env.GMTOOL_PATH ?? "gmtool",
    ),
    genymotionDir,
    scrcpyServerPath: firstExisting(
      [
        process.env.SCRCPY_SERVER_PATH ?? "",
        join(here, "..", "vendor", "scrcpy-server"),
        join(
          process.env.USERPROFILE ?? "",
          "scoop",
          "apps",
          "scrcpy",
          "4.1",
          "scrcpy-server",
        ),
      ],
      join(here, "..", "vendor", "scrcpy-server"),
    ),
    host: process.env.HOST_AGENT_HOST ?? "127.0.0.1",
    port: Number(process.env.HOST_AGENT_PORT ?? "8765"),
    token: process.env.ANDROID_REMOTE_TOKEN ?? "",
    leaseTtlMs: Number(process.env.LEASE_TTL_MS ?? "30000"),
    webDist: join(here, "..", "..", "web", "dist"),
  };
}
