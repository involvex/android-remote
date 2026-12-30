import type { Actor, AuditEntry } from "@android-remote/core";

export class AuditLog {
  private readonly entries: AuditEntry[] = [];

  record(entry: Omit<AuditEntry, "at">): void {
    this.entries.push({ ...entry, at: new Date().toISOString() });
    if (this.entries.length > 1000) {
      this.entries.splice(0, this.entries.length - 1000);
    }
  }

  list(limit = 100): AuditEntry[] {
    return this.entries.slice(-limit).reverse();
  }

  wrap<T>(
    actor: Actor,
    owner: string,
    deviceId: string | null,
    action: string,
    detail: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    return fn().then(
      (value) => {
        this.record({ actor, owner, deviceId, action, detail, ok: true });
        return value;
      },
      (error: unknown) => {
        this.record({
          actor,
          owner,
          deviceId,
          action,
          detail: error instanceof Error ? error.message : detail,
          ok: false,
        });
        throw error;
      },
    );
  }
}
