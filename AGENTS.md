# AGENTS.md

## Commands

- `bun install`
- `bun run setup:scrcpy`
- `bun run web:build`
- `bun run host-agent` — serves UI + REST + `/mcp` on port 8765
- `bun run --filter @android-remote/host-agent cli` — JSON device list
- `bun run typecheck`
- `bun test`
- `docker compose up --build` — web/API proxy only; host agent stays native

## Layout

- `packages/core` — shared types and parsers
- `apps/host-agent` — Windows ADB/gmtool/scrcpy agent
- `apps/web` — Vite React UI
- `apps/mcp-server` — stdio/HTTP MCP client over REST
- `apps/api-server` — Docker reverse proxy to the host agent

## Conventions

- TypeScript strict, ESM, Bun workspaces
- Windows tool paths passed as argv, never shell-interpolated
- Prefer system `adb` over Genymotion's bundled adb
- Device identity uses `ro.serialno` when ADB is online

## Gotchas

- Genymotion Desktop cannot run inside Docker on this Windows host
- Free Genymotion account: `admin list` works; `hwprofiles`/`osimages`/`admin details` returned `LICENSE_REQUIRED`
- Wi-Fi ADB serials are mDNS names and can change
- Do not auto-run `adb install` / `am start` / `monkey` on the user's physical device
- scrcpy-server must match 4.1; run `bun run setup:scrcpy`

## Current work

Bun runtime/package manager; control panel has keyboard shortcuts and swipe/long-press/wheel gestures.

## Learned preferences

- User runs disruptive ADB install/launch commands on the physical device themselves

## Learned workspace facts

- Genymotion 3.12.0 lives at `C:\Program Files\Genymobile\Genymotion`
- `gmtool --format json admin list` returns `instances[]` with `adb_serial`, `uuid`, `state`
- System adb is `C:\Users\lukas\AppData\Local\Android\Sdk\platform-tools\adb.exe`
