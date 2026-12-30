import type {
  DeviceState,
  GmtoolInstance,
  GmtoolListResult,
  UiNode,
} from "./types.js";

const ADB_STATES = new Set<DeviceState>([
  "device",
  "offline",
  "unauthorized",
  "bootloader",
  "recovery",
  "sideload",
]);

export type AdbDeviceRow = {
  serial: string;
  state: DeviceState;
  product: string | null;
  model: string | null;
  device: string | null;
  transportId: string | null;
};

export function parseAdbDevices(stdout: string): AdbDeviceRow[] {
  const rows: AdbDeviceRow[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("List of devices") || line.startsWith("*")) {
      continue;
    }
    const parts = line.split(/\s+/);
    const serial = parts[0];
    const stateToken = parts[1];
    if (!serial || !stateToken) {
      continue;
    }
    const state: DeviceState = ADB_STATES.has(stateToken as DeviceState)
      ? (stateToken as DeviceState)
      : "unknown";
    const kv = new Map<string, string>();
    for (const token of parts.slice(2)) {
      const idx = token.indexOf(":");
      if (idx > 0) {
        kv.set(token.slice(0, idx), token.slice(idx + 1));
      }
    }
    rows.push({
      serial,
      state,
      product: kv.get("product") ?? null,
      model: kv.get("model") ?? null,
      device: kv.get("device") ?? null,
      transportId: kv.get("transport_id") ?? null,
    });
  }
  return rows;
}

export function parseWmSize(
  stdout: string,
): { width: number; height: number } | null {
  const match = stdout.match(/(?:Physical|Override) size:\s*(\d+)x(\d+)/i);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

export function parseGmtoolJson(stdout: string): GmtoolListResult {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return { exit_code: 3, error: { message: "gmtool produced no JSON" } };
  }
  try {
    return JSON.parse(trimmed) as GmtoolListResult;
  } catch {
    return { exit_code: 3, error: { message: trimmed.slice(0, 400) } };
  }
}

export function gmtoolInstances(result: GmtoolListResult): GmtoolInstance[] {
  return result.instances ?? [];
}

const BOUNDS = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/;

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`${name}="([^"]*)"`));
  return match?.[1] ?? "";
}

export function parseUiAutomatorXml(xml: string): UiNode[] {
  const nodes: UiNode[] = [];
  const tags = xml.match(/<node\b[^>]*>/g) ?? [];
  for (const tag of tags) {
    const boundsRaw = attr(tag, "bounds");
    const boundsMatch = boundsRaw.match(BOUNDS);
    if (!boundsMatch) {
      continue;
    }
    nodes.push({
      text: decodeXml(attr(tag, "text")),
      contentDesc: decodeXml(attr(tag, "content-desc")),
      resourceId: attr(tag, "resource-id"),
      className: attr(tag, "class"),
      bounds: {
        left: Number(boundsMatch[1]),
        top: Number(boundsMatch[2]),
        right: Number(boundsMatch[3]),
        bottom: Number(boundsMatch[4]),
      },
      clickable: attr(tag, "clickable") === "true",
    });
  }
  return nodes;
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

export function findUiNode(
  nodes: UiNode[],
  query: { text?: string; contentDesc?: string; resourceId?: string },
): UiNode | null {
  const text = query.text?.toLowerCase();
  const desc = query.contentDesc?.toLowerCase();
  const id = query.resourceId;
  return (
    nodes.find((node) => {
      if (
        text &&
        !node.text.toLowerCase().includes(text) &&
        !node.contentDesc.toLowerCase().includes(text)
      ) {
        return false;
      }
      if (desc && !node.contentDesc.toLowerCase().includes(desc)) {
        return false;
      }
      if (id && node.resourceId !== id && !node.resourceId.endsWith(`/${id}`)) {
        return false;
      }
      return Boolean(text || desc || id);
    }) ?? null
  );
}

export function nodeCenter(node: UiNode): { x: number; y: number } {
  return {
    x: Math.round((node.bounds.left + node.bounds.right) / 2),
    y: Math.round((node.bounds.top + node.bounds.bottom) / 2),
  };
}

export function escapeAdbText(text: string): string {
  return text
    .replaceAll("\\", "\\\\")
    .replaceAll(" ", "%s")
    .replaceAll("'", "\\'")
    .replaceAll('"', '\\"')
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)")
    .replaceAll("&", "\\&")
    .replaceAll("<", "\\<")
    .replaceAll(">", "\\>")
    .replaceAll("|", "\\|")
    .replaceAll(";", "\\;");
}

export function normalizeKeycode(key: string): string {
  const trimmed = key.trim();
  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }
  const upper = trimmed.toUpperCase();
  return upper.startsWith("KEYCODE_") ? upper : `KEYCODE_${upper}`;
}
