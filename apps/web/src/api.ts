export type DeviceInfo = {
  id: string;
  serial: string | null;
  source: "physical" | "genymotion";
  name: string;
  model: string | null;
  androidVersion: string | null;
  state: string;
  screen: { width: number; height: number } | null;
  genymotionUuid: string | null;
};

export type Lease = {
  deviceId: string;
  owner: string;
  token: string;
  expiresAt: number;
};

const OWNER = "browser";

function headers(leaseToken?: string): HeadersInit {
  const h: Record<string, string> = {
    "content-type": "application/json",
    "x-android-remote-actor": "human",
    "x-android-remote-owner": OWNER,
  };
  if (leaseToken) {
    h["x-lease-token"] = leaseToken;
  }
  return h;
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return (await res.json()) as T;
}

export async function fetchDevices(): Promise<{
  devices: DeviceInfo[];
  leases: Lease[];
}> {
  return parse(await fetch("/api/devices"));
}

export async function acquireLease(
  deviceId: string,
  force = false,
): Promise<Lease> {
  const body = await parse<{ lease: Lease }>(
    await fetch(`/api/devices/${encodeURIComponent(deviceId)}/lease`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ owner: OWNER, force }),
    }),
  );
  return body.lease;
}

export async function heartbeat(
  deviceId: string,
  leaseToken: string,
): Promise<void> {
  await parse(
    await fetch(
      `/api/devices/${encodeURIComponent(deviceId)}/lease/heartbeat`,
      {
        method: "POST",
        headers: headers(leaseToken),
        body: JSON.stringify({}),
      },
    ),
  );
}

export async function releaseLease(
  deviceId: string,
  leaseToken: string,
): Promise<void> {
  await fetch(`/api/devices/${encodeURIComponent(deviceId)}/lease`, {
    method: "DELETE",
    headers: headers(leaseToken),
  });
}

export async function postControl(
  deviceId: string,
  leaseToken: string,
  path: string,
  body: unknown,
): Promise<void> {
  const res = await fetch(
    `/api/devices/${encodeURIComponent(deviceId)}/${path}`,
    {
      method: "POST",
      headers: headers(leaseToken),
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    throw new Error(await res.text());
  }
}

export async function fetchLogcat(deviceId: string): Promise<string> {
  const res = await fetch(
    `/api/devices/${encodeURIComponent(deviceId)}/logcat?lines=200`,
  );
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return res.text();
}

export async function fetchApps(deviceId: string): Promise<string[]> {
  const body = await parse<{ packages: string[] }>(
    await fetch(`/api/devices/${encodeURIComponent(deviceId)}/apps`),
  );
  return body.packages;
}

export async function fetchGenymotionStatus(): Promise<{ doctor: string }> {
  return parse(await fetch("/api/genymotion/status"));
}

export async function genymotionAction(
  id: string,
  action: "start" | "stop",
): Promise<void> {
  const res = await fetch(
    `/api/genymotion/${encodeURIComponent(id)}/${action}`,
    {
      method: "POST",
      headers: headers(),
      body: "{}",
    },
  );
  if (!res.ok) {
    throw new Error(await res.text());
  }
}

export function screenshotUrl(deviceId: string): string {
  return `/api/devices/${encodeURIComponent(deviceId)}/screenshot?t=${Date.now()}`;
}
