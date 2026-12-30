export type RemoteApiOptions = {
  baseUrl: string;
  token?: string;
  actor?: "human" | "mcp" | "rest";
  owner?: string;
};

export class RemoteApi {
  constructor(private readonly options: RemoteApiOptions) {}

  private headers(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-android-remote-actor": this.options.actor ?? "mcp",
      "x-android-remote-owner": this.options.owner ?? "mcp",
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
      const body = await res.text();
      throw new Error(body || `HTTP ${res.status}`);
    }
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
      return (await res.json()) as T;
    }
    return (await res.text()) as T;
  }

  async screenshot(deviceId: string): Promise<Buffer> {
    const headers: Record<string, string> = {
      "x-android-remote-actor": this.options.actor ?? "mcp",
    };
    if (this.options.token) {
      headers.authorization = `Bearer ${this.options.token}`;
    }
    const res = await fetch(
      `${this.options.baseUrl}/api/devices/${encodeURIComponent(deviceId)}/screenshot`,
      {
        headers,
      },
    );
    if (!res.ok) {
      throw new Error(await res.text());
    }
    return Buffer.from(await res.arrayBuffer());
  }
}
