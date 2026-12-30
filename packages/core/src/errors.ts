import type { ApiErrorBody } from "./types.js";

export class RemoteError extends Error {
  readonly code: string;
  readonly status: number;
  readonly hint: string | undefined;

  constructor(code: string, message: string, status = 400, hint?: string) {
    super(message);
    this.name = "RemoteError";
    this.code = code;
    this.status = status;
    this.hint = hint;
  }

  toJSON(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.hint ? { hint: this.hint } : {}),
      },
    };
  }
}

export function mapGmtoolExit(code: number, message: string): RemoteError {
  switch (code) {
    case 4:
      return new RemoteError("hypervisor_error", message, 503);
    case 5:
      return new RemoteError("device_not_found", message, 404);
    case 6:
      return new RemoteError(
        "cant_login",
        message,
        401,
        "Sign in to Genymotion with gmtool auth.",
      );
    case 9:
    case 14:
      return new RemoteError(
        "license_required",
        message,
        403,
        "Genymotion free accounts can list and start existing VMs; creating new templates may need a license.",
      );
    case 12:
      return new RemoteError("vm_not_stopped", message, 409);
    case 13:
      return new RemoteError("vm_not_started", message, 409);
    case 16:
      return new RemoteError("timeout", message, 504);
    case 17:
      return new RemoteError("already_exists", message, 409);
    case 18:
      return new RemoteError("ambiguous", message, 409);
    case 20:
      return new RemoteError("doctor_failed", message, 503);
    default:
      return new RemoteError("gmtool_failed", message, 500);
  }
}
