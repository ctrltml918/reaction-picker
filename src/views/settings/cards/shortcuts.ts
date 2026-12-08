import { openShortcutsCheatSheet } from "../../../components/dialog";
import { createSettingsCard } from "../../../components/settings-card";
import { createSlider } from "../../../components/slider";
import { api } from "../../../core/tauri";
import { Preferences } from "../../../core/types";
import { renderIcon } from "../../../icons";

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
      (p) =>
        MOD_NAMES[p.toLowerCase()] ??
        p.replace(/^Key|^Digit/i, "").replace(/^./, (c) => c.toUpperCase())
    )
    .join(" + ");

function formatHotkeyError(err: unknown): string {
  const msg = String(err ?? "");
  const lower = msg.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "That shortcut is already used by another app.";
  }
  if (lower.includes("invalid shortcut")) {
    return "That key combination isn't supported as a global shortcut.";
  }
  return `Couldn't use that shortcut: ${msg}`;
}

let recording = false;
let activeInput: HTMLInputElement | null = null;
let activeBtn: HTMLButtonElement | null = null;
let activeMsg: HTMLElement | null = null;
let onHotkeySavedCb: (() => void) | null = null;

export function isHotkeyRecording(): boolean {
  return recording;
}

export async function cancelHotkeyRecording() {
  if (!recording) return;
  recording = false;
  if (activeBtn) {
    activeBtn.classList.remove("recording");
    activeBtn.textContent = "Change…";
  }
  await api.setHotkeyRecording(false);
}

export async function handleHotkeyRecorderKey(e: KeyboardEvent) {
  e.preventDefault();
  if (e.code === "Escape") {
    await cancelHotkeyRecording();
    return;
  }
  if (MODIFIER_CODES.has(e.code)) return;

  const mods: string[] = [];
  if (e.ctrlKey) mods.push("ctrl");
  if (e.altKey) mods.push("alt");
  if (e.shiftKey) mods.push("shift");
  if (e.metaKey) mods.push("super");
  if (mods.length === 0) {
    if (activeMsg) {
      activeMsg.className = "msg err";
      activeMsg.textContent = "Include at least one of Ctrl, Alt, Shift, or Win.";
    }
    return;
  }

  const combo = [...mods, e.code].join("+");
  recording = false;
  if (activeBtn) {
    activeBtn.classList.remove("recording");
    activeBtn.textContent = "Change…";
  }

  try {
    await api.setHotkey(combo);
    if (activeInput) activeInput.value = prettyCombo(combo);
    if (activeMsg) {
      activeMsg.className = "msg";
      activeMsg.textContent = "Shortcut saved.";
    }
    onHotkeySavedCb?.();
  } catch (err) {
    if (activeMsg) {
      activeMsg.className = "msg err";
      activeMsg.textContent = formatHotkeyError(err);
    }
  }
}

export async function renderShortcutsCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>,
  onHotkeySaved: () => void
): Promise<HTMLElement[]> {
  onHotkeySavedCb = onHotkeySaved;
  const currentHk = await api.getHotkey().catch(() => "ctrl+shift+space");

  const row = document.createElement("div");
  row.className = "hotkey-control-row";

  const input = document.createElement("input");
  input.className = "fluent-input hotkey-display";
  input.readOnly = true;
  input.value = prettyCombo(currentHk);
  input.setAttribute("aria-label", "Global shortcut");

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Change…";

  const msg = document.createElement("div");
  msg.className = "msg";
  msg.setAttribute("role", "status");

  activeInput = input;
  activeBtn = btn;
  activeMsg = msg;

  btn.onclick = async () => {
    if (recording) {
      await cancelHotkeyRecording();
    } else {
      recording = true;
      btn.classList.add("recording");
      btn.textContent = "Press keys… (Esc)";
      msg.className = "msg";
      msg.textContent = "";
      await api.setHotkeyRecording(true);
    }
  };

  row.append(input, btn);

  const sheetBtn = document.createElement("button");
  sheetBtn.type = "button";
  sheetBtn.innerHTML = `${renderIcon("question", false)}<span>View shortcuts</span>`;
  sheetBtn.onclick = () => openShortcutsCheatSheet();

  return [
    createSettingsCard({
      icon: "keyboard",
      title: "Global shortcut",
      description: "The key combination that opens or hides the picker from anywhere (must include Ctrl, Alt, Shift, or Win).",
      control: row,
      footer: msg,
      searchKeywords: "hotkey keybind global summon shortcut",
    }),
    createSettingsCard({
      icon: "question",
      title: "Keyboard cheat sheet",
      description: "View all navigation, selection, and clipboard shortcuts inside the picker.",
      control: sheetBtn,
      searchKeywords: "cheat sheet help keys",
    }),
    createSettingsCard({
      icon: "clock",
      title: "Hold-Space preview delay",
      description: "Optional delay before Space or F3 opens the full-size preview overlay.",
      control: createSlider({
        min: 0,
        max: 800,
        step: 50,
        value: prefs.hold_preview_delay_ms,
        ariaLabel: "Hold-Space preview delay",
        formatValue: (v) => (v === 0 ? "Instant" : `${v}ms`),
        onChange: (v) => updatePrefs({ hold_preview_delay_ms: v }),
      }),
      searchKeywords: "space f3 preview delay",
    }),
  ];
}
