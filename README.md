# Android Remote

Watch and control real Android devices and Genymotion Desktop VMs from a browser, REST API, or MCP. The Windows host agent talks to `adb`, `gmtool`, and scrcpy. Docker is optional and only packages the web/API tier — Genymotion and USB/Wi-Fi devices stay on the host.

## Requirements

- Bun 1.2+
- Android SDK platform-tools (`adb`)
- Genymotion Desktop at `C:\Program Files\Genymobile\Genymotion` (optional)
- scrcpy 4.1 for live H.264 (screenshot polling is the fallback)

This machine already has a free Genymotion account signed in. `gmtool doctor` reports that no license is registered, so listing/starting an existing VM works while creating templates may return `LICENSE_REQUIRED`.

## Setup

```powershell
cd D:\repos\android-remote
copy .env.example .env
bun install
bun run setup:scrcpy
bun run web:build
```

`setup:scrcpy` copies `scrcpy-server` from the local scrcpy 4.1 install into `apps/host-agent/vendor/` (gitignored).

## Run without Docker

```powershell
bun run host-agent
```

Open http://127.0.0.1:8765

CLI discovery:

```powershell
bun run --filter @android-remote/host-agent cli
```

MCP stdio (Cursor / other agents), with the host agent already running:

```json
{
  "mcpServers": {
    "android-remote": {
      "command": "bun",
      "args": ["run", "mcp"],
      "cwd": "D:/repos/android-remote",
      "env": { "ANDROID_REMOTE_URL": "http://127.0.0.1:8765" }
    }
  }
}
```

HTTP MCP is also mounted at `http://127.0.0.1:8765/mcp`.

## Control panel

Take a lease, then click the device screen:

- Type on the physical keyboard to send letters to the focused field
- `Esc` Back, `Home` Home, `End` / `F2` Recents, arrows for the D-pad
- Drag or swipe on the screen to scroll; hold for a long press; mouse wheel also scrolls
- `C` take control, `Shift+C` force, `X` release, `R` rescan, `?` shortcut help

## Run with Docker

Keep the host agent running on Windows. Bind it so the container can reach it:

```powershell
$env:HOST_AGENT_HOST="0.0.0.0"
bun run host-agent
docker compose up --build
```

Open http://127.0.0.1:8080

## Safety

- Discovery is read-only.
- One lease holder controls a device at a time.
- Install, uninstall, launch, Genymotion delete/create/factory-reset require `confirm: true`.
- Prefer running `adb install` / `am start` yourself on a physical phone.

## Checks

```powershell
bun run typecheck
bun test
```
