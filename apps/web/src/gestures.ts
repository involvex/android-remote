export type Point = { x: number; y: number };

export type ScreenSize = { width: number; height: number };

export type GestureKind = "tap" | "swipe" | "longpress";

export type ClassifiedGesture = {
  kind: GestureKind;
  durationMs: number;
};

const MOVE_THRESHOLD = 24;
const LONG_PRESS_MS = 480;
const MIN_SWIPE_MS = 80;
const MAX_SWIPE_MS = 1200;

export function mapClientPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  screen: ScreenSize,
): Point | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return {
    x: ((clientX - rect.left) / rect.width) * screen.width,
    y: ((clientY - rect.top) / rect.height) * screen.height,
  };
}

export function classifyGesture(input: {
  start: Point;
  end: Point;
  durationMs: number;
  moveThreshold?: number;
  longPressMs?: number;
}): ClassifiedGesture {
  const distance = Math.hypot(
    input.end.x - input.start.x,
    input.end.y - input.start.y,
  );
  const moveThreshold = input.moveThreshold ?? MOVE_THRESHOLD;
  if (distance > moveThreshold) {
    return {
      kind: "swipe",
      durationMs: clamp(
        Math.round(input.durationMs),
        MIN_SWIPE_MS,
        MAX_SWIPE_MS,
      ),
    };
  }
  if (input.durationMs >= (input.longPressMs ?? LONG_PRESS_MS)) {
    return {
      kind: "longpress",
      durationMs: Math.max(Math.round(input.durationMs), 600),
    };
  }
  return { kind: "tap", durationMs: 0 };
}

export function wheelToSwipe(
  screen: ScreenSize,
  origin: Point,
  deltaX: number,
  deltaY: number,
): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  durationMs: number;
} | null {
  if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) {
    return null;
  }
  const scale = 0.55;
  const dx = clamp(-deltaX * scale, -screen.width * 0.45, screen.width * 0.45);
  const dy = clamp(
    -deltaY * scale,
    -screen.height * 0.45,
    screen.height * 0.45,
  );
  const x1 = clamp(origin.x, 8, screen.width - 8);
  const y1 = clamp(origin.y, 8, screen.height - 8);
  return {
    x1,
    y1,
    x2: clamp(x1 + dx, 0, screen.width),
    y2: clamp(y1 + dy, 0, screen.height),
    durationMs: 180,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
