import { describe, expect, it } from "bun:test";
import {
  escapeAdbText,
  findUiNode,
  parseAdbDevices,
  parseGmtoolJson,
  parseUiAutomatorXml,
  parseWmSize,
} from "./parse.js";

describe("parseAdbDevices", () => {
  it("parses a wifi device row", () => {
    const rows = parseAdbDevices(`List of devices attached
adb-HULFY5WW8H5H5DOF-ibBWk9._adb-tls-connect._tcp device product:dash_global model:2602BPC18G device:dash transport_id:82
`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.serial).toContain("adb-tls-connect");
    expect(rows[0]?.model).toBe("2602BPC18G");
    expect(rows[0]?.state).toBe("device");
  });
});

describe("parseWmSize", () => {
  it("reads physical size", () => {
    expect(parseWmSize("Physical size: 1280x2772\n")).toEqual({
      width: 1280,
      height: 2772,
    });
  });
});

describe("parseGmtoolJson", () => {
  it("reads instances", () => {
    const result = parseGmtoolJson(`{
      "exit_code": 0,
      "instances": [{ "name": "Genymotion Phone_1", "state": "off", "uuid": "abc", "adb_serial": "127.0.0.1:6554" }]
    }`);
    expect(result.instances?.[0]?.name).toBe("Genymotion Phone_1");
  });

  it("reads license errors", () => {
    const result = parseGmtoolJson(`{
      "error": { "message": "A license is required to use this feature" },
      "exit_code": 14
    }`);
    expect(result.exit_code).toBe(14);
  });
});

describe("uiautomator", () => {
  const xml = `<?xml version='1.0'?><hierarchy>
    <node text="Settings" content-desc="" resource-id="com.android:id/title" class="android.widget.TextView" clickable="true" bounds="[10,20][110,80]" />
  </hierarchy>`;

  it("finds a node by text", () => {
    const nodes = parseUiAutomatorXml(xml);
    const hit = findUiNode(nodes, { text: "set" });
    expect(hit?.text).toBe("Settings");
    expect(hit?.bounds.left).toBe(10);
  });
});

describe("escapeAdbText", () => {
  it("escapes spaces", () => {
    expect(escapeAdbText("hello world")).toBe("hello%sworld");
  });
});
