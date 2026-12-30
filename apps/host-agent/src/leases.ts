import { randomBytes } from "node:crypto";
import { RemoteError, type Actor, type Lease } from "@android-remote/core";

export class LeaseStore {
  private readonly leases = new Map<string, Lease>();

  constructor(private readonly ttlMs: number) {}

  get(deviceId: string): Lease | null {
    const lease = this.leases.get(deviceId);
    if (!lease) {
      return null;
    }
    if (lease.expiresAt <= Date.now()) {
      this.leases.delete(deviceId);
      return null;
    }
    return lease;
  }

  acquire(deviceId: string, owner: string, actor: Actor, force = false): Lease {
    const current = this.get(deviceId);
    if (current && current.owner !== owner && !force) {
      throw new RemoteError(
        "device_busy",
        `Device is controlled by ${current.owner}`,
        409,
        "Wait for the lease to expire or force-take over.",
      );
    }
    const lease: Lease = {
      deviceId,
      owner,
      actor,
      token: randomBytes(16).toString("hex"),
      expiresAt: Date.now() + this.ttlMs,
    };
    this.leases.set(deviceId, lease);
    return lease;
  }

  heartbeat(deviceId: string, token: string): Lease {
    const lease = this.require(deviceId, token);
    lease.expiresAt = Date.now() + this.ttlMs;
    this.leases.set(deviceId, lease);
    return lease;
  }

  release(deviceId: string, token: string): void {
    const lease = this.get(deviceId);
    if (!lease) {
      return;
    }
    if (lease.token !== token) {
      throw new RemoteError(
        "lease_mismatch",
        "Lease token does not match",
        403,
      );
    }
    this.leases.delete(deviceId);
  }

  require(deviceId: string, token: string | undefined): Lease {
    const lease = this.get(deviceId);
    if (!lease) {
      throw new RemoteError(
        "lease_required",
        "Acquire a device lease before controlling it",
        409,
      );
    }
    if (!token || lease.token !== token) {
      throw new RemoteError(
        "device_busy",
        `Device is controlled by ${lease.owner}`,
        409,
      );
    }
    return lease;
  }

  snapshot(): Lease[] {
    const now = Date.now();
    const live: Lease[] = [];
    for (const [id, lease] of this.leases) {
      if (lease.expiresAt <= now) {
        this.leases.delete(id);
      } else {
        live.push(lease);
      }
    }
    return live;
  }
}
