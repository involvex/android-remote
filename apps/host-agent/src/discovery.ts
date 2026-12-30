import {
  parseAdbDevices,
  parseWmSize,
  type DeviceInfo,
  type DeviceState,
  type GmtoolInstance,
} from "@android-remote/core";
import type { AdbClient } from "./adb.js";
import type { GmtoolClient } from "./gmtool.js";

function mapGenymotionState(state: string): DeviceState {
  const lower = state.toLowerCase();
  if (lower === "on" || lower === "online") {
    return "device";
  }
  if (lower === "off" || lower === "stopped") {
    return "off";
  }
  return "unknown";
}

async function enrichPhysical(
  adb: AdbClient,
  serial: string,
  fallbackModel: string | null,
): Promise<{
  id: string;
  model: string | null;
  androidVersion: string | null;
  screen: { width: number; height: number } | null;
}> {
  try {
    const [serialNo, model, version, size] = await Promise.all([
      adb.shell(serial, ["getprop", "ro.serialno"]).catch(() => ""),
      adb.shell(serial, ["getprop", "ro.product.model"]).catch(() => ""),
      adb
        .shell(serial, ["getprop", "ro.build.version.release"])
        .catch(() => ""),
      adb.shell(serial, ["wm", "size"]).catch(() => ""),
    ]);
    const stable = serialNo.trim() || serial;
    return {
      id: stable,
      model: model.trim() || fallbackModel,
      androidVersion: version.trim() || null,
      screen: parseWmSize(size),
    };
  } catch {
    return {
      id: serial,
      model: fallbackModel,
      androidVersion: null,
      screen: null,
    };
  }
}

export async function discoverDevices(
  adb: AdbClient,
  gmtool: GmtoolClient,
): Promise<DeviceInfo[]> {
  const [adbRaw, instances] = await Promise.all([
    adb.devicesRaw(),
    gmtool.list().catch(() => [] as GmtoolInstance[]),
  ]);
  const adbRows = parseAdbDevices(adbRaw);
  const bySerial = new Map(adbRows.map((row) => [row.serial, row]));
  const usedSerials = new Set<string>();
  const devices: DeviceInfo[] = [];

  for (const instance of instances) {
    const serial = instance.adb_serial ?? null;
    const adbRow = serial ? bySerial.get(serial) : undefined;
    if (serial) {
      usedSerials.add(serial);
    }
    let id = instance.uuid;
    let model: string | null = instance.recipe?.osimage?.name ?? instance.name;
    let androidVersion: string | null =
      instance.recipe?.osimage?.android_version ?? null;
    let screen: DeviceInfo["screen"] = null;
    let state = adbRow?.state ?? mapGenymotionState(instance.state);
    if (adbRow?.state === "device" && serial) {
      const extra = await enrichPhysical(adb, serial, model);
      id = extra.id || instance.uuid;
      model = extra.model ?? model;
      androidVersion = extra.androidVersion ?? androidVersion;
      screen = extra.screen;
      state = "device";
    }
    devices.push({
      id,
      serial,
      source: "genymotion",
      name: instance.name,
      model,
      androidVersion,
      state,
      screen,
      genymotionUuid: instance.uuid,
      transportId: adbRow?.transportId ?? null,
    });
  }

  for (const row of adbRows) {
    if (usedSerials.has(row.serial)) {
      continue;
    }
    if (
      row.serial.startsWith("127.0.0.1:") ||
      row.serial.startsWith("localhost:")
    ) {
      const extra =
        row.state === "device"
          ? await enrichPhysical(adb, row.serial, row.model)
          : {
              id: row.serial,
              model: row.model,
              androidVersion: null,
              screen: null,
            };
      devices.push({
        id: extra.id,
        serial: row.serial,
        source: "genymotion",
        name: extra.model ?? row.serial,
        model: extra.model,
        androidVersion: extra.androidVersion,
        state: row.state,
        screen: extra.screen,
        genymotionUuid: null,
        transportId: row.transportId,
      });
      continue;
    }
    const extra =
      row.state === "device"
        ? await enrichPhysical(adb, row.serial, row.model)
        : {
            id: row.serial,
            model: row.model,
            androidVersion: null,
            screen: null,
          };
    devices.push({
      id: extra.id,
      serial: row.serial,
      source: "physical",
      name: extra.model ?? row.model ?? row.serial,
      model: extra.model,
      androidVersion: extra.androidVersion,
      state: row.state,
      screen: extra.screen,
      genymotionUuid: null,
      transportId: row.transportId,
    });
  }

  return devices;
}

export function findDevice(
  devices: DeviceInfo[],
  id: string,
): DeviceInfo | undefined {
  return devices.find(
    (device) =>
      device.id === id ||
      device.serial === id ||
      device.genymotionUuid === id ||
      device.name === id,
  );
}
