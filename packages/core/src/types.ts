export type DeviceSource = "physical" | "genymotion";

export type DeviceState =
  | "device"
  | "offline"
  | "unauthorized"
  | "bootloader"
  | "recovery"
  | "sideload"
  | "off"
  | "unknown";

export type Actor = "human" | "mcp" | "rest";

export type DeviceInfo = {
  id: string;
  serial: string | null;
  source: DeviceSource;
  name: string;
  model: string | null;
  androidVersion: string | null;
  state: DeviceState;
  screen: { width: number; height: number } | null;
  genymotionUuid: string | null;
  transportId: string | null;
};

export type Lease = {
  deviceId: string;
  owner: string;
  actor: Actor;
  token: string;
  expiresAt: number;
};

export type AuditEntry = {
  at: string;
  actor: Actor;
  owner: string;
  deviceId: string | null;
  action: string;
  detail: string;
  ok: boolean;
};

export type UiNode = {
  text: string;
  contentDesc: string;
  resourceId: string;
  className: string;
  bounds: { left: number; top: number; right: number; bottom: number };
  clickable: boolean;
};

export type GmtoolInstance = {
  adb_serial?: string;
  adb_serial_port?: number;
  name: string;
  state: string;
  uuid: string;
  recipe?: {
    osimage?: {
      android_version?: string;
      api_version?: string;
      architecture?: string;
      name?: string;
    };
  };
};

export type GmtoolListResult = {
  exit_code: number;
  exit_code_desc?: string;
  instances?: GmtoolInstance[];
  error?: { message?: string; details?: string };
};

export const CONFIRM_ACTIONS = [
  "install",
  "uninstall",
  "launch",
  "reboot",
  "genymotion_delete",
  "genymotion_factoryreset",
  "genymotion_create",
] as const;

export type ConfirmAction = (typeof CONFIRM_ACTIONS)[number];

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    hint?: string;
  };
};
