import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "4.1";
const EXPECTED_SHA256 =
  "deacb991ed2509715160ffdc7907e47b4160eb30d1566217e9047fd5b8850cae";
const here = dirname(fileURLToPath(import.meta.url));
const vendorDir = join(here, "..", "vendor");
const dest = join(vendorDir, "scrcpy-server");

const candidates = [
  process.env.SCRCPY_SERVER_PATH,
  join(
    process.env.USERPROFILE ?? "",
    "scoop",
    "apps",
    "scrcpy",
    VERSION,
    "scrcpy-server",
  ),
  join(
    process.env.USERPROFILE ?? "",
    "scoop",
    "apps",
    "scrcpy",
    "current",
    "scrcpy-server",
  ),
  "C:\\Users\\lukas\\scoop\\apps\\scrcpy\\4.1\\scrcpy-server",
].filter(Boolean);

async function sha256(path) {
  const buf = await readFile(path);
  return createHash("sha256").update(buf).digest("hex");
}

async function main() {
  await mkdir(vendorDir, { recursive: true });
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      await copyFile(candidate, dest);
      const hash = await sha256(dest);
      await writeFile(
        join(vendorDir, "scrcpy-server.sha256"),
        `${hash}  scrcpy-server\n`,
      );
      console.log(`Copied scrcpy-server ${VERSION} from ${candidate}`);
      console.log(`sha256 ${hash}`);
      if (hash !== EXPECTED_SHA256) {
        console.warn(
          "Hash differs from the pinned scoop 4.1 binary; streaming still uses this local copy.",
        );
      }
      return;
    }
  }
  const url = `https://github.com/Genymobile/scrcpy/releases/download/v${VERSION}/scrcpy-win64-v${VERSION}.zip`;
  throw new Error(
    `scrcpy-server not found locally. Install scrcpy ${VERSION} or set SCRCPY_SERVER_PATH. Optional download: ${url}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
