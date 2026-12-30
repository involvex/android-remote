import { RemoteError } from "@android-remote/core";
import type { CommandRunner } from "./exec.js";

export class AdbClient {
  constructor(
    private readonly runner: CommandRunner,
    private readonly adbPath: string,
  ) {}

  async devicesRaw(): Promise<string> {
    const result = await this.runner.execFile(this.adbPath, ["devices", "-l"]);
    if (result.code !== 0) {
      throw new RemoteError(
        "adb_failed",
        result.stderr || "adb devices failed",
        500,
      );
    }
    return result.stdout;
  }

  async shell(
    serial: string,
    args: string[],
    timeoutMs = 20000,
  ): Promise<string> {
    const result = await this.runner.execFile(
      this.adbPath,
      ["-s", serial, "shell", ...args],
      timeoutMs,
    );
    if (result.code !== 0) {
      throw new RemoteError(
        "adb_shell_failed",
        result.stderr || result.stdout || "adb shell failed",
        500,
      );
    }
    return result.stdout.replace(/\r/g, "");
  }

  async execOut(
    serial: string,
    args: string[],
    timeoutMs = 20000,
  ): Promise<Buffer> {
    const result = await this.runner.execFileBuffer(
      this.adbPath,
      ["-s", serial, "exec-out", ...args],
      timeoutMs,
    );
    if (result.code !== 0) {
      throw new RemoteError(
        "adb_exec_out_failed",
        result.stderr || "adb exec-out failed",
        500,
      );
    }
    return result.stdout;
  }

  async run(
    serial: string | null,
    args: string[],
    timeoutMs = 30000,
  ): Promise<string> {
    const full = serial ? ["-s", serial, ...args] : args;
    const result = await this.runner.execFile(this.adbPath, full, timeoutMs);
    if (result.code !== 0) {
      throw new RemoteError(
        "adb_failed",
        result.stderr || result.stdout || "adb failed",
        500,
      );
    }
    return result.stdout;
  }

  async push(
    serial: string,
    localPath: string,
    remotePath: string,
  ): Promise<void> {
    await this.run(serial, ["push", localPath, remotePath], 60000);
  }

  async pull(
    serial: string,
    remotePath: string,
    localPath: string,
  ): Promise<void> {
    await this.run(serial, ["pull", remotePath, localPath], 60000);
  }

  async forward(serial: string, local: string, remote: string): Promise<void> {
    await this.run(serial, ["forward", local, remote]);
  }

  async forwardRemove(serial: string, local: string): Promise<void> {
    await this.runner.execFile(this.adbPath, [
      "-s",
      serial,
      "forward",
      "--remove",
      local,
    ]);
  }
}
