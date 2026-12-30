import { describe, expect, it } from "bun:test";
import { AdbClient } from "./adb.js";
import { discoverDevices } from "./discovery.js";
import type { CommandRunner } from "./exec.js";
import { GmtoolClient } from "./gmtool.js";

function runner(map: Record<string, string>): CommandRunner {
  return {
    async execFile(file, args) {
      const key = `${file} ${args.join(" ")}`;
      const hit = Object.entries(map).find(([pattern]) =>
        key.includes(pattern),
      );
      return { stdout: hit?.[1] ?? "", stderr: "", code: 0 };
    },
    async execFileBuffer() {
      return { stdout: Buffer.alloc(0), stderr: "", code: 0 };
    },
  };
}

describe("discoverDevices", () => {
  it("merges a wifi phone and a stopped genymotion vm", async () => {
    const fake = runner({
      "devices -l": `List of devices attached
adb-PHONE._adb-tls-connect._tcp device product:dash_global model:2602BPC18G device:dash transport_id:82
`,
      "getprop ro.serialno": "HULFY5WW8H5H5DOF\n",
      "getprop ro.product.model": "2602BPC18G\n",
      "getprop ro.build.version.release": "17\n",
      "wm size": "Physical size: 1280x2772\n",
      "admin list": JSON.stringify({
        exit_code: 0,
        instances: [
          {
            name: "Genymotion Phone_1",
            state: "off",
            uuid: "7f61d8ee-f0c8-4ae0-9b2a-dfe55cdb08c8",
            adb_serial: "127.0.0.1:6554",
            recipe: {
              osimage: { android_version: "15.0.0", name: "Android 15.0" },
            },
          },
        ],
      }),
    });
    const devices = await discoverDevices(
      new AdbClient(fake, "adb"),
      new GmtoolClient(fake, "gmtool"),
    );
    expect(devices).toHaveLength(2);
    expect(
      devices.some(
        (d) => d.source === "physical" && d.id === "HULFY5WW8H5H5DOF",
      ),
    ).toBe(true);
    expect(
      devices.some((d) => d.source === "genymotion" && d.state === "off"),
    ).toBe(true);
  });
});
