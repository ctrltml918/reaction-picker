import { api } from "./tauri";

const MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);

const MOD_NAMES: Record<string, string> = {
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift",
  super: "Win",
};

export const prettyCombo = (combo: string) =>
  combo
    .split("+")
    .map(
      (part) =>
        MOD_NAMES[part.toLowerCase()] ??
        part.replace(/^Key|^Digit/i, "").replace(/^./, (char) => char.toUpperCase()),
    )
    .join(" + ");

type RecorderCallbacks = {
  onRecordingChange: (recording: boolean) => void;
  onMessage: (message: string, isError?: boolean) => void;
  onSaved: () => void;
};

let recording = false;
let callbacks: RecorderCallbacks | null = null;

function formatHotkeyError(error: unknown): string {
  const message = String(error ?? "");
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "That shortcut is already used by another app.";
  }
  if (lower.includes("invalid shortcut")) {
    return "That key combination isn't supported as a global shortcut.";
  }
  return `Couldn't use that shortcut: ${message}`;
}

export function isHotkeyRecording(): boolean {
  return recording;
}

export async function startHotkeyRecording(nextCallbacks: RecorderCallbacks) {
  callbacks = nextCallbacks;
  recording = true;
  callbacks.onRecordingChange(true);
  callbacks.onMessage("");
  try {
    await api.setHotkeyRecording(true);
  } catch (error) {
    recording = false;
    callbacks.onRecordingChange(false);
    callbacks.onMessage(`Couldn't start shortcut recording: ${error}`, true);
  }
}

export async function cancelHotkeyRecording() {
  if (!recording) return;
  recording = false;
  callbacks?.onRecordingChange(false);
  try {
    await api.setHotkeyRecording(false);
  } catch (error) {
    callbacks?.onMessage(`Couldn't stop shortcut recording: ${error}`, true);
  }
}

export async function handleHotkeyRecorderKey(event: KeyboardEvent) {
  event.preventDefault();
  if (event.code === "Escape") {
    await cancelHotkeyRecording();
    return;
  }
  if (MODIFIER_CODES.has(event.code)) return;

  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push("ctrl");
  if (event.altKey) modifiers.push("alt");
  if (event.shiftKey) modifiers.push("shift");
  if (event.metaKey) modifiers.push("super");
  if (modifiers.length === 0) {
    callbacks?.onMessage("Include at least one of Ctrl, Alt, Shift, or Win.", true);
    return;
  }

  const combo = [...modifiers, event.code].join("+");
  recording = false;
  callbacks?.onRecordingChange(false);

  try {
    await api.setHotkey(combo);
    callbacks?.onMessage("Shortcut saved.");
    callbacks?.onSaved();
  } catch (error) {
    callbacks?.onMessage(formatHotkeyError(error), true);
  }
}
