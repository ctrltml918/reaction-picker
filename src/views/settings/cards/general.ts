import { createSelect, createSettingsCard } from "../../../components/settings-card";
import { createToggle } from "../../../components/toggle";
import { api } from "../../../core/tauri";
import { Preferences } from "../../../core/types";

export async function renderGeneralCards(
  prefs: Preferences,
  updatePrefs: (patch: Partial<Preferences>) => Promise<void>
): Promise<HTMLElement[]> {
  const autostartEnabled = await api.getAutostart().catch(() => false);
  const autoMsg = document.createElement("div");
  autoMsg.className = "msg";
  autoMsg.setAttribute("role", "status");

  const autostartToggle = createToggle(autostartEnabled, "Start with Windows", async (wanted) => {
    const input = autostartToggle.querySelector("input")!;
    try {
      await api.setAutostart(wanted);
      autoMsg.classList.remove("err");
      autoMsg.textContent = wanted
        ? "Will launch quietly when you sign in."
        : "Won't start automatically.";
    } catch (err) {
      input.checked = !wanted;
      autoMsg.classList.add("err");
      autoMsg.textContent = `Couldn't change autostart: ${err}`;
    }
  });

  return [
    createSettingsCard({
      icon: "desktop",
      title: "Start with Windows",
      description: "Launch in the background when you sign in so the shortcut is always ready.",
      control: autostartToggle,
      footer: autoMsg,
      searchKeywords: "autostart startup login boot",
    }),
    createSettingsCard({
      icon: "pin",
      title: "Start hidden in tray",
      description: "Keep the popup hidden on launch until summoned via hotkey or tray icon.",
      control: createToggle(prefs.start_hidden, "Start hidden in tray", (v) =>
        updatePrefs({ start_hidden: v })
      ),
      searchKeywords: "tray background launch open",
    }),
    createSettingsCard({
      icon: "dismiss",
      title: "Hide when focus is lost",
      description: "Automatically dismiss the picker when clicking outside the window.",
      control: createToggle(prefs.hide_on_blur, "Hide when focus is lost", (v) =>
        updatePrefs({ hide_on_blur: v })
      ),
      searchKeywords: "blur dismiss focus auto hide",
    }),
    createSettingsCard({
      icon: "pin",
      title: "Always on top",
      description: "Float the picker above other application windows.",
      control: createToggle(prefs.always_on_top, "Always on top", (v) =>
        updatePrefs({ always_on_top: v })
      ),
      searchKeywords: "topmost float z-order",
    }),
    createSettingsCard({
      icon: "options",
      title: "Show in taskbar",
      description: "Display Reaction Picker on the Windows taskbar while open.",
      control: createToggle(prefs.show_in_taskbar, "Show in taskbar", (v) =>
        updatePrefs({ show_in_taskbar: v })
      ),
      searchKeywords: "taskbar alt tab window",
    }),
    createSettingsCard({
      icon: "desktop",
      title: "Popup monitor",
      description: "Choose which display the picker opens on when summoned.",
      control: createSelect(
        [
          { value: "cursor", label: "Follow cursor" },
          { value: "primary", label: "Primary monitor" },
          { value: "last_used", label: "Last used position" },
        ],
        prefs.monitor_mode,
        "Popup monitor",
        (v) => updatePrefs({ monitor_mode: v })
      ),
      searchKeywords: "display screen cursor monitor position",
    }),
  ];
}
