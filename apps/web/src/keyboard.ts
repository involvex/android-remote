export type KeyInput = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
};

export type KeyAction =
  | { type: "key"; key: string }
  | { type: "text"; text: string }
  | { type: "ui"; action: UiAction };

export type UiAction =
  | "toggle-help"
  | "rescan"
  | "take-control"
  | "force-control"
  | "release"
  | "focus-screen"
  | "close-help";

export type KeyContext = {
  screenFocused: boolean;
  hasLease: boolean;
  helpOpen: boolean;
  typing: boolean;
};

const SPECIAL_KEYS: Record<string, string> = {
  Escape: "BACK",
  Backspace: "DEL",
  Delete: "FORWARD_DEL",
  Enter: "ENTER",
  Tab: "TAB",
  " ": "SPACE",
  ArrowUp: "DPAD_UP",
  ArrowDown: "DPAD_DOWN",
  ArrowLeft: "DPAD_LEFT",
  ArrowRight: "DPAD_RIGHT",
  Home: "HOME",
  End: "APP_SWITCH",
  PageUp: "VOLUME_UP",
  PageDown: "VOLUME_DOWN",
  Pause: "POWER",
  ContextMenu: "MENU",
  AudioVolumeUp: "VOLUME_UP",
  AudioVolumeDown: "VOLUME_DOWN",
  AudioVolumeMute: "VOLUME_MUTE",
  MediaPlayPause: "MEDIA_PLAY_PAUSE",
  F2: "APP_SWITCH",
};

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function mapKeyboardEvent(
  event: KeyInput,
  context: KeyContext,
): KeyAction | null {
  if (context.typing) {
    return null;
  }

  const modifier = Boolean(event.ctrlKey || event.metaKey);
  if (event.key === "?" || (event.shiftKey && event.key === "/")) {
    return { type: "ui", action: "toggle-help" };
  }
  if (context.helpOpen && event.key === "Escape") {
    return { type: "ui", action: "close-help" };
  }

  if (!context.screenFocused) {
    if (event.key === "r" || event.key === "R") {
      return { type: "ui", action: "rescan" };
    }
    if (event.key === "c" || event.key === "C") {
      return {
        type: "ui",
        action: event.shiftKey ? "force-control" : "take-control",
      };
    }
    if (event.key === "x" || event.key === "X") {
      return { type: "ui", action: "release" };
    }
    if (event.key === "Enter") {
      return { type: "ui", action: "focus-screen" };
    }
  }

  if (!context.hasLease) {
    return null;
  }

  if (event.altKey && event.key === "ArrowLeft") {
    return { type: "key", key: "BACK" };
  }
  if (
    event.altKey &&
    (event.key === "Home" || event.key === "h" || event.key === "H")
  ) {
    return { type: "key", key: "HOME" };
  }
  if (modifier) {
    return null;
  }

  const special = SPECIAL_KEYS[event.key];
  if (special) {
    return { type: "key", key: special };
  }

  if (context.screenFocused && event.key.length === 1 && !event.altKey) {
    return { type: "text", text: event.key };
  }

  return null;
}

export const SHORTCUT_HELP: Array<{ keys: string; action: string }> = [
  {
    keys: "Click screen, then type",
    action: "Send letters to the focused field",
  },
  { keys: "Esc", action: "Back" },
  { keys: "Home", action: "Home" },
  { keys: "End / F2", action: "Recents" },
  { keys: "Arrows", action: "D-pad" },
  { keys: "Enter / Backspace", action: "Enter / delete" },
  { keys: "PgUp / PgDn", action: "Volume up / down" },
  { keys: "Pause", action: "Power" },
  { keys: "Alt+Left", action: "Back" },
  { keys: "Drag / swipe", action: "Swipe to scroll" },
  { keys: "Hold", action: "Long press" },
  { keys: "Mouse wheel", action: "Scroll" },
  { keys: "R", action: "Rescan devices" },
  { keys: "C / Shift+C", action: "Take control / force" },
  { keys: "X", action: "Release lease" },
  { keys: "?", action: "Show this help" },
];
