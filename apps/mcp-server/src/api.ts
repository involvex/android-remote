export type RemoteApiOptions = {
  baseUrl: string;
  token?: string;
};

export class RemoteApi {
  constructor(private readonly options: RemoteApiOptions) {}

  private headers(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-android-remote-actor": "mcp",
      "x-android-remote-owner": "mcp",
      ...extra,
    };
    if (this.options.token) {
      headers.authorization = `Bearer ${this.options.token}`;
    }
    return headers;
  }

  async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.options.baseUrl}${path}`, {
      ...init,
      headers: {
        ...this.headers(),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) {
      throw new Error((await res.text()) || `HTTP ${res.status}`);
    }
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
      return (await res.json()) as T;
    }
    return (await res.text()) as T;
  }

  async screenshot(deviceId: string): Promise<Buffer> {
    const headers: Record<string, string> = { "x-android-remote-actor": "mcp" };
    if (this.options.token) {
      headers.authorization = `Bearer ${this.options.token}`;
    }
    const res = await fetch(
      `${this.options.baseUrl}/api/devices/${encodeURIComponent(deviceId)}/screenshot`,
      { headers },
    );
    if (!res.ok) {
      throw new Error(await res.text());
    }
    return Buffer.from(await res.arrayBuffer());
  }
}

export function apiFromEnv(): RemoteApi {
  return new RemoteApi({
    baseUrl: process.env.ANDROID_REMOTE_URL ?? "http://127.0.0.1:8765",
    token: process.env.ANDROID_REMOTE_TOKEN ?? "",
  });
}
