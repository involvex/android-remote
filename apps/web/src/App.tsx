import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  acquireLease,
  fetchApps,
  fetchDevices,
  fetchGenymotionStatus,
  fetchLogcat,
  genymotionAction,
  heartbeat,
  postControl,
  releaseLease,
  screenshotUrl,
  type DeviceInfo,
  type Lease,
} from "./api";
import { classifyGesture, mapClientPoint, wheelToSwipe } from "./gestures";
import { isTypingTarget, mapKeyboardEvent, SHORTCUT_HELP } from "./keyboard";

type StreamMode = "idle" | "scrcpy" | "screenshot";

type PointerSession = {
  start: { x: number; y: number };
  current: { x: number; y: number };
  startedAt: number;
};

function screenFromTarget(
  event: ReactPointerEvent<HTMLCanvasElement | HTMLImageElement>,
  screen: { width: number; height: number } | null,
): { x: number; y: number } | null {
  if (!screen) {
    return null;
  }
  return mapClientPoint(
    event.clientX,
    event.clientY,
    event.currentTarget.getBoundingClientRect(),
    screen,
  );
}

export function App() {
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lease, setLease] = useState<Lease | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logcat, setLogcat] = useState("");
  const [apps, setApps] = useState<string[]>([]);
  const [doctor, setDoctor] = useState("");
  const [mode, setMode] = useState<StreamMode>("idle");
  const [shot, setShot] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [screenFocused, setScreenFocused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  const decoderRef = useRef<VideoDecoder | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pointerRef = useRef<PointerSession | null>(null);
  const queueRef = useRef(Promise.resolve());
  const selectedRef = useRef<DeviceInfo | null>(null);
  const leaseRef = useRef<Lease | null>(null);
  const helpOpenRef = useRef(false);
  const screenFocusedRef = useRef(false);

  const selected = useMemo(
    () => devices.find((device) => device.id === selectedId) ?? null,
    [devices, selectedId],
  );

  selectedRef.current = selected;
  leaseRef.current = lease;
  helpOpenRef.current = helpOpen;
  screenFocusedRef.current = screenFocused;

  const enqueue = useCallback((task: () => Promise<void>) => {
    queueRef.current = queueRef.current.then(task).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Control failed");
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchDevices();
      setDevices(data.devices);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not list devices");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    void fetchGenymotionStatus()
      .then((status) => setDoctor(status.doctor))
      .catch(() => setDoctor("Genymotion status unavailable"));
  }, []);

  useEffect(() => {
    if (!lease || !selected) {
      return;
    }
    const timer = window.setInterval(() => {
      void heartbeat(selected.id, lease.token).catch(() => undefined);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [lease, selected]);

  const selectedState = selected?.state;
  const selectedOnlineId =
    selected && selectedState === "device" ? selected.id : null;

  useEffect(() => {
    const safeCloseDecoder = () => {
      try {
        decoderRef.current?.close();
      } catch {
        // Decoder may already be closed after a configure failure.
      }
      decoderRef.current = null;
    };
    safeCloseDecoder();
    wsRef.current?.close();
    wsRef.current = null;
    setMode("idle");
    setShot((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    if (!selectedOnlineId) {
      return;
    }

    let fallbackTimer: number | undefined;
    let cancelled = false;
    const startFallback = () => {
      if (cancelled) {
        return;
      }
      setMode("screenshot");
      if (fallbackTimer !== undefined) {
        return;
      }
      const tick = async () => {
        if (cancelled) {
          return;
        }
        try {
          const res = await fetch(screenshotUrl(selectedOnlineId));
          if (!res.ok) {
            throw new Error("screenshot failed");
          }
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          setShot((prev) => {
            if (prev) {
              URL.revokeObjectURL(prev);
            }
            return url;
          });
        } catch {
          // Keep the last good frame if a poll fails.
        }
        if (!cancelled) {
          fallbackTimer = window.setTimeout(() => {
            void tick();
          }, 700);
        }
      };
      fallbackTimer = window.setTimeout(() => {
        void tick();
      }, 0);
    };

    startFallback();

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d") ?? null;
    if (!("VideoDecoder" in window) || !canvas || !ctx) {
      return () => {
        cancelled = true;
        if (fallbackTimer !== undefined) {
          window.clearTimeout(fallbackTimer);
        }
      };
    }

    let decoder: VideoDecoder;
    try {
      decoder = new VideoDecoder({
        output: (frame) => {
          if (cancelled) {
            frame.close();
            return;
          }
          canvas.width = frame.displayWidth;
          canvas.height = frame.displayHeight;
          ctx.drawImage(frame, 0, 0);
          frame.close();
          setMode("scrcpy");
          if (fallbackTimer !== undefined) {
            window.clearTimeout(fallbackTimer);
            fallbackTimer = undefined;
          }
        },
        error: () => startFallback(),
      });
      decoder.configure({ codec: "avc1.42E01E", optimizeForLatency: true });
      decoderRef.current = decoder;
    } catch {
      return () => {
        cancelled = true;
        if (fallbackTimer !== undefined) {
          window.clearTimeout(fallbackTimer);
        }
      };
    }

    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(
      `${proto}://${window.location.host}/ws/devices/${encodeURIComponent(selectedOnlineId)}`,
    );
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;
    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        return;
      }
      const bytes = new Uint8Array(event.data as ArrayBuffer);
      const kind = bytes[0];
      const keyframe = bytes[1] === 1;
      const payload = bytes.subarray(2);
      try {
        decoder.decode(
          new EncodedVideoChunk({
            type: kind === 1 || keyframe ? "key" : "delta",
            timestamp: performance.now() * 1000,
            data: payload,
          }),
        );
      } catch {
        startFallback();
      }
    };
    ws.onerror = () => startFallback();

    return () => {
      cancelled = true;
      ws.close();
      safeCloseDecoder();
      if (fallbackTimer !== undefined) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [selectedOnlineId]);

  const takeControl = useCallback(
    async (force = false) => {
      const device = selectedRef.current;
      if (!device) {
        return;
      }
      try {
        const next = await acquireLease(device.id, force);
        setLease(next);
        setError(null);
        window.setTimeout(() => {
          const surface =
            mode === "scrcpy" ? canvasRef.current : imageRef.current;
          surface?.focus();
        }, 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Lease failed");
      }
    },
    [mode],
  );

  const dropControl = useCallback(async () => {
    const device = selectedRef.current;
    const current = leaseRef.current;
    if (!device || !current) {
      return;
    }
    await releaseLease(device.id, current.token);
    setLease(null);
  }, []);

  const sendKey = useCallback(
    (key: string) => {
      const device = selectedRef.current;
      const current = leaseRef.current;
      if (!device || !current) {
        return;
      }
      enqueue(() => postControl(device.id, current.token, "keyevent", { key }));
    },
    [enqueue],
  );

  const sendText = useCallback(
    (text: string) => {
      const device = selectedRef.current;
      const current = leaseRef.current;
      if (!device || !current || !text) {
        return;
      }
      enqueue(() => postControl(device.id, current.token, "text", { text }));
    },
    [enqueue],
  );

  const sendSwipe = useCallback(
    (body: {
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      durationMs: number;
    }) => {
      const device = selectedRef.current;
      const current = leaseRef.current;
      if (!device || !current) {
        return;
      }
      enqueue(() => postControl(device.id, current.token, "swipe", body));
    },
    [enqueue],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = mapKeyboardEvent(event, {
        screenFocused: screenFocusedRef.current,
        hasLease: Boolean(leaseRef.current),
        helpOpen: helpOpenRef.current,
        typing: isTypingTarget(event.target),
      });
      if (!action) {
        return;
      }
      event.preventDefault();
      switch (action.type) {
        case "ui":
          switch (action.action) {
            case "toggle-help":
              setHelpOpen((open) => !open);
              break;
            case "close-help":
              setHelpOpen(false);
              break;
            case "rescan":
              void refresh();
              break;
            case "take-control":
              void takeControl(false);
              break;
            case "force-control":
              void takeControl(true);
              break;
            case "release":
              void dropControl();
              break;
            case "focus-screen": {
              const surface = canvasRef.current?.classList.contains("hidden")
                ? imageRef.current
                : canvasRef.current;
              surface?.focus();
              break;
            }
            default: {
              const exhaustive: never = action.action;
              throw new Error(`Unhandled UI action: ${String(exhaustive)}`);
            }
          }
          break;
        case "key":
          sendKey(action.key);
          break;
        case "text":
          sendText(action.text);
          break;
        default: {
          const exhaustive: never = action;
          throw new Error(`Unhandled key action: ${String(exhaustive)}`);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dropControl, refresh, sendKey, sendText, takeControl]);

  useEffect(() => {
    const phone = phoneRef.current;
    if (!phone) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      const device = selectedRef.current;
      const current = leaseRef.current;
      if (!device?.screen || !current) {
        return;
      }
      const surface =
        (mode === "scrcpy" ? canvasRef.current : imageRef.current) ??
        canvasRef.current;
      if (!surface) {
        return;
      }
      event.preventDefault();
      const origin = mapClientPoint(
        event.clientX,
        event.clientY,
        surface.getBoundingClientRect(),
        device.screen,
      );
      if (!origin) {
        return;
      }
      const swipe = wheelToSwipe(
        device.screen,
        origin,
        event.deltaX,
        event.deltaY,
      );
      if (swipe) {
        sendSwipe(swipe);
      }
    };
    phone.addEventListener("wheel", onWheel, { passive: false });
    return () => phone.removeEventListener("wheel", onWheel);
  }, [mode, selectedOnlineId, sendSwipe]);

  function onPointerDown(
    event: ReactPointerEvent<HTMLCanvasElement | HTMLImageElement>,
  ) {
    const device = selectedRef.current;
    if (!device) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    const point = screenFromTarget(event, device.screen);
    if (!point) {
      return;
    }
    pointerRef.current = {
      start: point,
      current: point,
      startedAt: performance.now(),
    };
  }

  function onPointerMove(
    event: ReactPointerEvent<HTMLCanvasElement | HTMLImageElement>,
  ) {
    const session = pointerRef.current;
    const device = selectedRef.current;
    if (!session || !device) {
      return;
    }
    const point = screenFromTarget(event, device.screen);
    if (point) {
      session.current = point;
    }
  }

  function onPointerUp(
    event: ReactPointerEvent<HTMLCanvasElement | HTMLImageElement>,
  ) {
    const session = pointerRef.current;
    pointerRef.current = null;
    const device = selectedRef.current;
    const current = leaseRef.current;
    if (!session || !device || !current) {
      return;
    }
    const end = screenFromTarget(event, device.screen) ?? session.current;
    const gesture = classifyGesture({
      start: session.start,
      end,
      durationMs: performance.now() - session.startedAt,
    });
    if (gesture.kind === "swipe") {
      sendSwipe({
        x1: session.start.x,
        y1: session.start.y,
        x2: end.x,
        y2: end.y,
        durationMs: gesture.durationMs,
      });
      return;
    }
    if (gesture.kind === "longpress") {
      sendSwipe({
        x1: session.start.x,
        y1: session.start.y,
        x2: session.start.x,
        y2: session.start.y,
        durationMs: gesture.durationMs,
      });
      return;
    }
    enqueue(() => postControl(device.id, current.token, "tap", end));
  }

  function onPointerCancel() {
    pointerRef.current = null;
  }

  const surfaceProps = {
    tabIndex: 0,
    draggable: false,
    onFocus: () => setScreenFocused(true),
    onBlur: () => setScreenFocused(false),
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  } as const;

  return (
    <div className="shell">
      <header className="top">
        <div>
          <p className="eyebrow">Host agent · ADB · Genymotion</p>
          <h1>Android Remote</h1>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className="ghost"
            onClick={() => setHelpOpen((open) => !open)}
          >
            Shortcuts
          </button>
          <button type="button" onClick={() => void refresh()}>
            Rescan
          </button>
        </div>
      </header>

      {error ? <div className="banner">{error}</div> : null}

      {helpOpen ? (
        <div className="help" role="dialog" aria-label="Keyboard shortcuts">
          <div className="help-head">
            <h2>Shortcuts</h2>
            <button
              type="button"
              className="ghost"
              onClick={() => setHelpOpen(false)}
            >
              Close
            </button>
          </div>
          <dl>
            {SHORTCUT_HELP.map((row) => (
              <div key={row.keys}>
                <dt>{row.keys}</dt>
                <dd>{row.action}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <main className="layout">
        <aside className="rail">
          <h2>Devices</h2>
          <ul className="device-list">
            {devices.map((device) => (
              <li key={device.id}>
                <button
                  type="button"
                  className={
                    device.id === selectedId ? "device active" : "device"
                  }
                  onClick={() => {
                    setSelectedId(device.id);
                    setLease(null);
                  }}
                >
                  <span className={`badge ${device.source}`}>
                    {device.source}
                  </span>
                  <strong>{device.name}</strong>
                  <span className="meta">
                    {device.state}
                    {device.androidVersion
                      ? ` · Android ${device.androidVersion}`
                      : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <section className="doctor">
            <h2>Genymotion</h2>
            <pre>{doctor || "Checking…"}</pre>
          </section>
        </aside>

        <section className="stage">
          {selected ? (
            <>
              <div className="stage-head">
                <div>
                  <h2>{selected.name}</h2>
                  <p>
                    {selected.model} · {selected.serial ?? "no adb serial"} ·
                    stream {mode}
                    {lease
                      ? screenFocused
                        ? " · keyboard live"
                        : " · click screen for keys"
                      : ""}
                  </p>
                </div>
                <div className="lease-box">
                  {lease ? (
                    <>
                      <span>Lease held</span>
                      <button type="button" onClick={() => void dropControl()}>
                        Release
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void takeControl(false)}
                      >
                        Take control
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void takeControl(true)}
                      >
                        Force
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="phone" ref={phoneRef}>
                <canvas
                  ref={canvasRef}
                  className={mode === "scrcpy" ? "screen" : "screen hidden"}
                  aria-label={`${selected.name} live screen`}
                  {...surfaceProps}
                />
                {mode !== "scrcpy" && shot ? (
                  <img
                    ref={imageRef}
                    className="screen"
                    src={shot}
                    alt={`${selected.name} screen`}
                    {...surfaceProps}
                  />
                ) : null}
                {selected.state !== "device" ? (
                  <div className="offline">
                    <p>Device is {selected.state}.</p>
                    {selected.source === "genymotion" &&
                    selected.genymotionUuid ? (
                      <button
                        type="button"
                        onClick={() =>
                          void genymotionAction(
                            selected.genymotionUuid ?? selected.name,
                            "start",
                          ).then(() => refresh())
                        }
                      >
                        Start VM
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="keys">
                <button
                  type="button"
                  disabled={!lease}
                  onClick={() => sendKey("BACK")}
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!lease}
                  onClick={() => sendKey("HOME")}
                >
                  Home
                </button>
                <button
                  type="button"
                  disabled={!lease}
                  onClick={() => sendKey("APP_SWITCH")}
                >
                  Recents
                </button>
                <button
                  type="button"
                  disabled={!lease}
                  onClick={() => sendKey("POWER")}
                >
                  Power
                </button>
                {selected.source === "genymotion" ? (
                  <button
                    type="button"
                    onClick={() =>
                      void genymotionAction(
                        selected.genymotionUuid ?? selected.name,
                        "stop",
                      ).then(() => refresh())
                    }
                  >
                    Stop VM
                  </button>
                ) : null}
              </div>

              <form
                className="type-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!lease || !typed) {
                    return;
                  }
                  sendText(typed);
                  setTyped("");
                }}
              >
                <input
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  placeholder="Type into the focused field"
                  disabled={!lease}
                />
                <button type="submit" disabled={!lease}>
                  Send
                </button>
              </form>
              <p className="hint">
                Click the screen, then type or swipe. Press ? for shortcuts.
                Drag to scroll; hold for a long press; use the wheel to scroll.
              </p>
            </>
          ) : (
            <div className="empty">
              Select a device to watch and control it.
            </div>
          )}
        </section>

        <aside className="rail right">
          <h2>Logcat</h2>
          <button
            type="button"
            disabled={!selected || selected.state !== "device"}
            onClick={() => {
              if (!selected) {
                return;
              }
              void fetchLogcat(selected.id)
                .then(setLogcat)
                .catch((err: unknown) => {
                  setLogcat(
                    err instanceof Error ? err.message : "logcat failed",
                  );
                });
            }}
          >
            Refresh log
          </button>
          <pre className="log">{logcat || "No log loaded."}</pre>
          <h2>Packages</h2>
          <button
            type="button"
            disabled={!selected || selected.state !== "device"}
            onClick={() => {
              if (!selected) {
                return;
              }
              void fetchApps(selected.id)
                .then(setApps)
                .catch(() => setApps([]));
            }}
          >
            List apps
          </button>
          <ul className="apps">
            {apps.slice(0, 40).map((pkg) => (
              <li key={pkg}>{pkg}</li>
            ))}
          </ul>
          <p className="hint">
            Install, uninstall, and launch stay gated behind confirm in the API.
            Run those yourself on a physical phone if you prefer.
          </p>
        </aside>
      </main>
    </div>
  );
}
