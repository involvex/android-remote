# User-run smoke checklist

Do these yourself on the physical phone. The agent will not run install/launch commands.

1. Start the host agent: `bun run host-agent`
2. Open http://127.0.0.1:8765 and confirm the Wi-Fi device appears.
3. Optional: take a screenshot in the UI (read-only).
4. If you want to install an APK:

```powershell
adb -s <SERIAL> install -r C:\path\to\app.apk
```

5. If you want to launch an app:

```powershell
adb -s <SERIAL> shell am start -W -n <package>/<activity>
```

Replace `<SERIAL>` with the current `adb devices` serial. Wi-Fi serials look like `adb-…_adb-tls-connect._tcp`.
