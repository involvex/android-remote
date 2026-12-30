import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ExecResult = {
  stdout: string;
  stderr: string;
  code: number;
};

export type ExecBufferResult = {
  stdout: Buffer;
  stderr: string;
  code: number;
};

export type CommandRunner = {
  execFile(
    file: string,
    args: string[],
    timeoutMs?: number,
  ): Promise<ExecResult>;
  execFileBuffer(
    file: string,
    args: string[],
    timeoutMs?: number,
  ): Promise<ExecBufferResult>;
};

export const nodeRunner: CommandRunner = {
  async execFile(file, args, timeoutMs = 20000) {
    try {
      const { stdout, stderr } = await execFileAsync(file, args, {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 20 * 1024 * 1024,
        encoding: "utf8",
      });
      return { stdout: String(stdout), stderr: String(stderr), code: 0 };
    } catch (error) {
      const err = error as {
        stdout?: string;
        stderr?: string;
        code?: number | string;
        message?: string;
      };
      return {
        stdout: String(err.stdout ?? ""),
        stderr: String(err.stderr ?? err.message ?? ""),
        code: typeof err.code === "number" ? err.code : 1,
      };
    }
  },

  async execFileBuffer(file, args, timeoutMs = 20000) {
    try {
      const { stdout, stderr } = await execFileAsync(file, args, {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 30 * 1024 * 1024,
        encoding: "buffer",
      });
      return {
        stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout),
        stderr: Buffer.isBuffer(stderr)
          ? stderr.toString("utf8")
          : String(stderr),
        code: 0,
      };
    } catch (error) {
      const err = error as {
        stdout?: Buffer | string;
        stderr?: Buffer | string;
        code?: number | string;
        message?: string;
      };
      const stdout = err.stdout
        ? Buffer.isBuffer(err.stdout)
          ? err.stdout
          : Buffer.from(err.stdout)
        : Buffer.alloc(0);
      const stderr = err.stderr
        ? Buffer.isBuffer(err.stderr)
          ? err.stderr.toString("utf8")
          : String(err.stderr)
        : String(err.message ?? "");
      return {
        stdout,
        stderr,
        code: typeof err.code === "number" ? err.code : 1,
      };
    }
  },
};
