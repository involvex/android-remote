import { describe, expect, it } from "bun:test";
import { mapKeyboardEvent } from "./keyboard";

const idle = {
  screenFocused: false,
  hasLease: true,
  helpOpen: false,
  typing: false,
};

describe("mapKeyboardEvent", () => {
  it("ignores keys while the type box is focused", () => {
    expect(
      mapKeyboardEvent({ key: "Escape" }, { ...idle, typing: true }),
    ).toBeNull();
  });

  it("maps panel shortcuts when the screen is not focused", () => {
    expect(mapKeyboardEvent({ key: "c" }, idle)).toEqual({
      type: "ui",
      action: "take-control",
    });
    expect(mapKeyboardEvent({ key: "C", shiftKey: true }, idle)).toEqual({
      type: "ui",
      action: "force-control",
    });
    expect(mapKeyboardEvent({ key: "r" }, idle)).toEqual({
      type: "ui",
      action: "rescan",
    });
  });

  it("sends system keys when a lease is held", () => {
    expect(mapKeyboardEvent({ key: "Escape" }, idle)).toEqual({
      type: "key",
      key: "BACK",
    });
    expect(mapKeyboardEvent({ key: "Home" }, idle)).toEqual({
      type: "key",
      key: "HOME",
    });
    expect(mapKeyboardEvent({ key: "End" }, idle)).toEqual({
      type: "key",
      key: "APP_SWITCH",
    });
  });

  it("types letters only after the screen is focused", () => {
    expect(mapKeyboardEvent({ key: "a" }, idle)).toBeNull();
    expect(
      mapKeyboardEvent({ key: "a" }, { ...idle, screenFocused: true }),
    ).toEqual({
      type: "text",
      text: "a",
    });
  });
});
