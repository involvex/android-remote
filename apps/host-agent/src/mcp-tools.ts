import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { RemoteApi } from "./remote-api.js";

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

function errorResult(error: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: error instanceof Error ? error.message : String(error),
      },
    ],
    isError: true,
  };
}

export function createAndroidRemoteMcp(api: RemoteApi): McpServer {
  const server = new McpServer({ name: "android-remote", version: "0.1.0" });

  server.registerTool(
    "list_devices",
    {
      description: "List physical Android devices and Genymotion VMs",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textResult(await api.request("/api/devices"));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "acquire_lease",
    {
      description:
        "Acquire exclusive control of a device before tap/type/install",
      inputSchema: z.object({
        deviceId: z.string(),
        force: z.boolean().optional(),
      }),
    },
    async ({ deviceId, force }) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(deviceId)}/lease`,
            {
              method: "POST",
              body: JSON.stringify({ owner: "mcp", force: Boolean(force) }),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "screenshot",
    {
      description: "Capture a PNG screenshot of the device screen",
      inputSchema: z.object({ deviceId: z.string() }),
    },
    async ({ deviceId }) => {
      try {
        const png = await api.screenshot(deviceId);
        return {
          content: [
            {
              type: "image" as const,
              data: png.toString("base64"),
              mimeType: "image/png",
            },
          ],
        };
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "tap",
    {
      description:
        "Tap device coordinates. Requires a lease token from acquire_lease.",
      inputSchema: z.object({
        deviceId: z.string(),
        leaseToken: z.string(),
        x: z.number(),
        y: z.number(),
      }),
    },
    async ({ deviceId, leaseToken, x, y }) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(deviceId)}/tap`,
            {
              method: "POST",
              headers: { "x-lease-token": leaseToken },
              body: JSON.stringify({ x, y }),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "swipe",
    {
      description: "Swipe on the device. Requires a lease token.",
      inputSchema: z.object({
        deviceId: z.string(),
        leaseToken: z.string(),
        x1: z.number(),
        y1: z.number(),
        x2: z.number(),
        y2: z.number(),
        durationMs: z.number().optional(),
      }),
    },
    async (input) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(input.deviceId)}/swipe`,
            {
              method: "POST",
              headers: { "x-lease-token": input.leaseToken },
              body: JSON.stringify(input),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "type_text",
    {
      description: "Type text into the focused field. Requires a lease token.",
      inputSchema: z.object({
        deviceId: z.string(),
        leaseToken: z.string(),
        text: z.string(),
      }),
    },
    async ({ deviceId, leaseToken, text }) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(deviceId)}/text`,
            {
              method: "POST",
              headers: { "x-lease-token": leaseToken },
              body: JSON.stringify({ text }),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "keyevent",
    {
      description:
        "Send a keyevent such as BACK, HOME, ENTER. Requires a lease token.",
      inputSchema: z.object({
        deviceId: z.string(),
        leaseToken: z.string(),
        key: z.string(),
      }),
    },
    async ({ deviceId, leaseToken, key }) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(deviceId)}/keyevent`,
            {
              method: "POST",
              headers: { "x-lease-token": leaseToken },
              body: JSON.stringify({ key }),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "ui_find_tap",
    {
      description:
        "Dump the UI hierarchy, find a node by text/content-desc/resource-id, and tap its center.",
      inputSchema: z.object({
        deviceId: z.string(),
        leaseToken: z.string(),
        text: z.string().optional(),
        contentDesc: z.string().optional(),
        resourceId: z.string().optional(),
      }),
    },
    async (input) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(input.deviceId)}/ui-find-tap`,
            {
              method: "POST",
              headers: { "x-lease-token": input.leaseToken },
              body: JSON.stringify(input),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "install_apk",
    {
      description:
        "Install an APK from a host path. Requires confirm=true and a lease.",
      inputSchema: z.object({
        deviceId: z.string(),
        leaseToken: z.string(),
        apkPath: z.string(),
        confirm: z.boolean(),
      }),
    },
    async ({ deviceId, leaseToken, apkPath, confirm }) => {
      try {
        return textResult(
          await api.request(
            `/api/devices/${encodeURIComponent(deviceId)}/install`,
            {
              method: "POST",
              headers: { "x-lease-token": leaseToken },
              body: JSON.stringify({ apkPath, confirm }),
            },
          ),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "logcat",
    {
      description: "Read recent logcat lines from a device",
      inputSchema: z.object({
        deviceId: z.string(),
        lines: z.number().optional(),
      }),
    },
    async ({ deviceId, lines }) => {
      try {
        const text = await api.request<string>(
          `/api/devices/${encodeURIComponent(deviceId)}/logcat?lines=${lines ?? 200}`,
        );
        return { content: [{ type: "text" as const, text }] };
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "genymotion_start",
    {
      description: "Start a Genymotion VM by name or uuid",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      try {
        return textResult(
          await api.request(`/api/genymotion/${encodeURIComponent(id)}/start`, {
            method: "POST",
            body: "{}",
          }),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "genymotion_stop",
    {
      description: "Stop a Genymotion VM by name or uuid",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      try {
        return textResult(
          await api.request(`/api/genymotion/${encodeURIComponent(id)}/stop`, {
            method: "POST",
            body: "{}",
          }),
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "genymotion_status",
    {
      description: "Show Genymotion doctor output and VM list",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textResult(await api.request("/api/genymotion/status"));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}
