import {
  mapGmtoolExit,
  parseGmtoolJson,
  RemoteError,
  type GmtoolInstance,
  type GmtoolListResult,
} from "@android-remote/core";
import type { CommandRunner } from "./exec.js";

export class GmtoolClient {
  constructor(
    private readonly runner: CommandRunner,
    private readonly gmtoolPath: string,
  ) {}

  async run(args: string[], timeoutMs = 30000): Promise<GmtoolListResult> {
    const result = await this.runner.execFile(
      this.gmtoolPath,
      ["--format", "json", ...args],
      timeoutMs,
    );
    const parsed = parseGmtoolJson(result.stdout || result.stderr);
    const exit = parsed.exit_code ?? result.code;
    if (exit !== 0) {
      const message =
        parsed.error?.message || result.stderr || `gmtool exited ${exit}`;
      throw mapGmtoolExit(exit, message);
    }
    return parsed;
  }

  async list(): Promise<GmtoolInstance[]> {
    try {
      const result = await this.run(["admin", "list"]);
      return result.instances ?? [];
    } catch (error) {
      if (error instanceof RemoteError && error.code === "license_required") {
        return [];
      }
      throw error;
    }
  }

  async doctor(): Promise<string> {
    const result = await this.runner.execFile(
      this.gmtoolPath,
      ["doctor"],
      30000,
    );
    return (result.stdout || result.stderr).trim();
  }

  async start(nameOrUuid: string): Promise<GmtoolListResult> {
    return this.run(["-t", "180", "admin", "start", nameOrUuid], 200000);
  }

  async stop(nameOrUuid: string): Promise<GmtoolListResult> {
    return this.run(["-t", "60", "admin", "stop", nameOrUuid], 90000);
  }

  async wait(nameOrUuid: string): Promise<GmtoolListResult> {
    return this.run(["-t", "180", "admin", "wait", nameOrUuid], 200000);
  }

  async delete(nameOrUuid: string): Promise<GmtoolListResult> {
    return this.run(["admin", "delete", nameOrUuid], 60000);
  }

  async factoryReset(nameOrUuid: string): Promise<GmtoolListResult> {
    return this.run(["admin", "factoryreset", nameOrUuid], 60000);
  }

  async create(name: string, profile: string): Promise<GmtoolListResult> {
    return this.run(["admin", "create", profile, name], 120000);
  }

  async hwprofiles(): Promise<unknown> {
    return this.run(["admin", "hwprofiles"]);
  }

  async osimages(): Promise<unknown> {
    return this.run(["admin", "osimages"]);
  }

  async adbConnect(nameOrUuid: string): Promise<GmtoolListResult> {
    return this.run(["device", "adbconnect", nameOrUuid]);
  }
}
