import { describe, expect, it } from "bun:test";
import { classifyGesture, mapClientPoint, wheelToSwipe } from "./gestures";

describe("mapClientPoint", () => {
  it("scales a click into device pixels", () => {
    expect(
      mapClientPoint(
        50,
        100,
        { left: 0, top: 0, width: 100, height: 200 },
        { width: 1280, height: 2772 },
      ),
    ).toEqual({ x: 640, y: 1386 });
  });
});

describe("classifyGesture", () => {
  it("treats a short still press as a tap", () => {
    expect(
      classifyGesture({
        start: { x: 10, y: 10 },
        end: { x: 12, y: 11 },
        durationMs: 120,
      }),
    ).toEqual({ kind: "tap", durationMs: 0 });
  });

  it("treats a hold as a long press", () => {
    expect(
      classifyGesture({
        start: { x: 40, y: 80 },
        end: { x: 41, y: 80 },
        durationMs: 700,
      }),
    ).toEqual({ kind: "longpress", durationMs: 700 });
  });

  it("treats a drag as a swipe and keeps the gesture duration", () => {
    expect(
      classifyGesture({
        start: { x: 200, y: 900 },
        end: { x: 210, y: 400 },
        durationMs: 340,
      }),
    ).toEqual({ kind: "swipe", durationMs: 340 });
  });
});

describe("wheelToSwipe", () => {
  it("turns a downward wheel into an upward content swipe", () => {
    const swipe = wheelToSwipe(
      { width: 1000, height: 2000 },
      { x: 500, y: 1000 },
      0,
      120,
    );
    expect(swipe).not.toBeNull();
    expect(swipe?.y2).toBeLessThan(swipe?.y1 ?? 0);
  });
});
