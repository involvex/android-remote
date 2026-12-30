import type { Request, Response, NextFunction } from "express";
import { RemoteError, type Actor } from "@android-remote/core";

export function actorFrom(req: Request): Actor {
  const header = String(req.header("x-android-remote-actor") ?? "rest");
  if (header === "human" || header === "mcp" || header === "rest") {
    return header;
  }
  return "rest";
}

export function ownerFrom(req: Request): string {
  return String(
    req.header("x-android-remote-owner") ?? req.body?.owner ?? "anonymous",
  );
}

export function leaseTokenFrom(req: Request): string | undefined {
  const header = req.header("x-lease-token");
  if (header) {
    return header;
  }
  if (typeof req.body?.leaseToken === "string") {
    return req.body.leaseToken;
  }
  return undefined;
}

export function requireConfirm(body: unknown): void {
  if (
    !body ||
    typeof body !== "object" ||
    (body as { confirm?: unknown }).confirm !== true
  ) {
    throw new RemoteError(
      "confirm_required",
      "This action needs confirm: true",
      400,
      "Install, uninstall, launch, reboot, and Genymotion delete/create/reset are gated.",
    );
  }
}

export function sendError(res: Response, error: unknown): void {
  if (error instanceof RemoteError) {
    res.status(error.status).json(error.toJSON());
    return;
  }
  const message = error instanceof Error ? error.message : "Unknown error";
  res.status(500).json({ error: { code: "internal", message } });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch((error: unknown) => sendError(res, error));
  };
}
