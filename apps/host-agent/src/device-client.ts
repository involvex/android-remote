import {
  escapeAdbText,
  findUiNode,
  nodeCenter,
  normalizeKeycode,
  parseUiAutomatorXml,
  parseWmSize,
  RemoteError,
  type DeviceInfo,
  type UiNode,
} from "@android-remote/core";
import type { AdbClient } from "./adb.js";

function requireSerial(device: DeviceInfo): string {
  if (!device.serial || device.state !== "device") {
    throw new RemoteError(
      "device_offline",
      `${device.name} is not connected over ADB`,
      409,
      device.source === "genymotion"
        ? "Start the Genymotion VM first."
        : "Reconnect the device.",
    );
  }
  return device.serial;
}

export class DeviceClient {
  constructor(private readonly adb: AdbClient) {}

  async tap(device: DeviceInfo, x: number, y: number): Promise<void> {
    await this.adb.shell(requireSerial(device), [
      "input",
      "tap",
      String(Math.round(x)),
      String(Math.round(y)),
    ]);
  }

  async swipe(
    device: DeviceInfo,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    durationMs = 300,
  ): Promise<void> {
    await this.adb.shell(requireSerial(device), [
      "input",
      "swipe",
      String(Math.round(x1)),
      String(Math.round(y1)),
      String(Math.round(x2)),
      String(Math.round(y2)),
      String(Math.round(durationMs)),
    ]);
  }

  async text(device: DeviceInfo, text: string): Promise<void> {
    await this.adb.shell(requireSerial(device), [
      "input",
      "text",
      escapeAdbText(text),
    ]);
  }

  async keyevent(device: DeviceInfo, key: string): Promise<void> {
    await this.adb.shell(requireSerial(device), [
      "input",
      "keyevent",
      normalizeKeycode(key),
    ]);
  }

  async screenshot(device: DeviceInfo): Promise<Buffer> {
    return this.adb.execOut(requireSerial(device), ["screencap", "-p"], 20000);
  }

  async screenSize(
    device: DeviceInfo,
  ): Promise<{ width: number; height: number }> {
    if (device.screen) {
      return device.screen;
    }
    const parsed = parseWmSize(
      await this.adb.shell(requireSerial(device), ["wm", "size"]),
    );
    if (!parsed) {
      throw new RemoteError(
        "screen_size_unknown",
        "Could not read wm size",
        500,
      );
    }
    return parsed;
  }

  async uiDump(device: DeviceInfo): Promise<UiNode[]> {
    const serial = requireSerial(device);
    await this.adb.shell(
      serial,
      ["uiautomator", "dump", "/sdcard/window_dump.xml"],
      30000,
    );
    const xml = await this.adb.shell(
      serial,
      ["cat", "/sdcard/window_dump.xml"],
      20000,
    );
    return parseUiAutomatorXml(xml);
  }

  async uiFindTap(
    device: DeviceInfo,
    query: { text?: string; contentDesc?: string; resourceId?: string },
  ): Promise<{ x: number; y: number; node: UiNode }> {
    const nodes = await this.uiDump(device);
    const node = findUiNode(nodes, query);
    if (!node) {
      throw new RemoteError(
        "ui_node_not_found",
        "No UI node matched the query",
        404,
      );
    }
    const center = nodeCenter(node);
    await this.tap(device, center.x, center.y);
    return { ...center, node };
  }

  async listPackages(device: DeviceInfo): Promise<string[]> {
    const out = await this.adb.shell(requireSerial(device), [
      "pm",
      "list",
      "packages",
    ]);
    return out
      .split(/\n/)
      .map((line) => line.replace(/^package:/, "").trim())
      .filter(Boolean)
      .sort();
  }

  async installApk(device: DeviceInfo, apkPath: string): Promise<string> {
    return this.adb.run(
      requireSerial(device),
      ["install", "-r", apkPath],
      120000,
    );
  }

  async uninstall(device: DeviceInfo, packageName: string): Promise<string> {
    return this.adb.run(
      requireSerial(device),
      ["uninstall", packageName],
      60000,
    );
  }

  async launch(device: DeviceInfo, packageName: string): Promise<string> {
    return this.adb.shell(requireSerial(device), [
      "monkey",
      "-p",
      packageName,
      "-c",
      "android.intent.category.LAUNCHER",
      "1",
    ]);
  }

  async push(
    device: DeviceInfo,
    localPath: string,
    remotePath: string,
  ): Promise<void> {
    await this.adb.push(requireSerial(device), localPath, remotePath);
  }

  async pull(
    device: DeviceInfo,
    remotePath: string,
    localPath: string,
  ): Promise<void> {
    await this.adb.pull(requireSerial(device), remotePath, localPath);
  }

  async logcat(device: DeviceInfo, lines = 200): Promise<string> {
    return this.adb.run(
      requireSerial(device),
      ["logcat", "-d", "-t", String(lines)],
      20000,
    );
  }
}
