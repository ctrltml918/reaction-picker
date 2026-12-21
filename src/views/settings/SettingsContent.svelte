<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../../core/store";
  import { showToast } from "../../core/toast";
  import type { Preferences, SettingsCategory } from "../../core/types";
  import { renderIcon, type IconName } from "../../icons";
  import { updateSettingsPreferences } from "./settings";
  import { SETTINGS_CATEGORIES } from "./nav";
  import SettingsExtras from "./SettingsExtras.svelte";

  type PreferenceKey = keyof Preferences;
  type Option = { value: string; label: string };
  type Control =
    | { kind: "toggle"; key: PreferenceKey; label: string }
    | { kind: "select"; key: PreferenceKey; label: string; options: Option[] }
    | { kind: "segment"; key: PreferenceKey; label: string; options: Option[] }
    | { kind: "slider"; key: PreferenceKey; label: string; min: number; max: number; step: number; unit: string };
  type Card = { icon: IconName; title: string; description: string; keywords: string; control?: Control };

  const options = (values: Array<[string, string]>): Option[] =>
    values.map(([value, label]) => ({ value, label }));

  const cards: Record<SettingsCategory, Card[]> = {
    general: [
      { icon: "pin", title: "Start hidden in tray", description: "Keep the popup hidden on launch until summoned via hotkey or tray icon.", keywords: "tray background launch open", control: { kind: "toggle", key: "start_hidden", label: "Start hidden in tray" } },
      { icon: "dismiss", title: "Hide when focus is lost", description: "Automatically dismiss the picker when clicking outside the window.", keywords: "blur dismiss focus auto hide", control: { kind: "toggle", key: "hide_on_blur", label: "Hide when focus is lost" } },
      { icon: "pin", title: "Always on top", description: "Float the picker above other application windows.", keywords: "topmost float z-order", control: { kind: "toggle", key: "always_on_top", label: "Always on top" } },
      { icon: "options", title: "Show in taskbar", description: "Display Reaction Picker on the Windows taskbar while open.", keywords: "taskbar alt tab window", control: { kind: "toggle", key: "show_in_taskbar", label: "Show in taskbar" } },
      { icon: "desktop", title: "Popup monitor", description: "Choose which display the picker opens on when summoned.", keywords: "display screen cursor monitor position", control: { kind: "select", key: "monitor_mode", label: "Popup monitor", options: options([["cursor", "Follow cursor (centered)"], ["primary", "Primary monitor"], ["last_used", "Last used position"]]) } },
    ],
    appearance: [
      { icon: "systemTheme", title: "Theme", description: "Follow your Windows color mode or lock to light or dark.", keywords: "dark light system appearance", control: { kind: "segment", key: "theme_mode", label: "Theme", options: options([["system", "System"], ["light", "Light"], ["dark", "Dark"]]) } },
      { icon: "color", title: "Accent color source", description: "Use the Windows accent color or a custom tint.", keywords: "accent highlight color windows", control: { kind: "segment", key: "accent_mode", label: "Accent color source", options: options([["windows", "Windows"], ["custom", "Custom"]]) } },
      { icon: "desktop", title: "Window backdrop", description: "Acrylic blurs the desktop; Mica samples wallpaper on Windows 11; Solid guarantees contrast.", keywords: "material acrylic mica solid glass transparency", control: { kind: "select", key: "backdrop_material", label: "Window backdrop", options: options([["acrylic", "Acrylic (default)"], ["mica", "Mica (Win 11)"], ["solid", "Solid"]]) } },
      { icon: "options", title: "Surface opacity", description: "Adjust translucency when Acrylic or Mica is active.", keywords: "transparency alpha opacity blur", control: { kind: "slider", key: "backdrop_opacity", label: "Surface opacity", min: 30, max: 100, step: 5, unit: "%" } },
      { icon: "play", title: "Reduce motion", description: "Minimize hover and view transition animations.", keywords: "animation motion accessibility", control: { kind: "toggle", key: "reduce_motion", label: "Reduce motion" } },
      { icon: "edit", title: "Tile labels", description: "Choose when image names appear over reaction tiles.", keywords: "filename label title overlay", control: { kind: "segment", key: "card_labels", label: "Tile labels", options: options([["always", "Always"], ["hover", "On hover"], ["never", "Never"]]) } },
      { icon: "tag", title: "GIF indicator badge", description: "Show a GIF badge on animated reactions.", keywords: "gif badge animation", control: { kind: "toggle", key: "show_badge_gif", label: "GIF indicator badge" } },
      { icon: "tag", title: "Use count badge", description: "Show the copy count on frequently used reactions.", keywords: "usage count badge", control: { kind: "toggle", key: "show_badge_use_count", label: "Use count badge" } },
      { icon: "tag", title: "Folder badge", description: "Show the library folder on reaction tiles.", keywords: "folder badge", control: { kind: "toggle", key: "show_badge_folder", label: "Folder badge" } },
      { icon: "tag", title: "Tag pills", description: "Show tags on reaction tiles.", keywords: "tags badge", control: { kind: "toggle", key: "show_badge_tags", label: "Tag pills" } },
    ],
    library: [
      { icon: "refresh", title: "Watch folders for changes", description: "Automatically refresh when files are added, renamed, or deleted.", keywords: "watcher auto refresh filesystem notify", control: { kind: "toggle", key: "watch_folders", label: "Watch folders for changes" } },
    ],
    grid: [
      { icon: "mosaic", title: "Grid layout", description: "Choose how reaction tiles are arranged.", keywords: "mosaic justified uniform masonry rows", control: { kind: "segment", key: "grid_layout", label: "Grid layout", options: options([["mosaic", "Mosaic"], ["justified", "Justified"], ["uniform", "Uniform"]]) } },
      { icon: "grid", title: "Tile size", description: "Base tile size in each layout mode.", keywords: "size density compact comfortable scale", control: { kind: "slider", key: "tile_size", label: "Tile size", min: 72, max: 168, step: 4, unit: "px" } },
      { icon: "options", title: "Grid spacing", description: "Gap between reaction tiles.", keywords: "gap gutter padding margin", control: { kind: "slider", key: "grid_gap", label: "Grid spacing", min: 4, max: 20, step: 2, unit: "px" } },
      { icon: "image", title: "Image fit", description: "Contain shows the full image; Crop fills the tile.", keywords: "contain cover crop letterbox aspect", control: { kind: "segment", key: "image_fit", label: "Image fit", options: options([["contain", "Contain"], ["crop", "Crop"]]) } },
      { icon: "color", title: "Contain letterbox", description: "Background fill behind contained images.", keywords: "ambient blur backdrop scrim", control: { kind: "segment", key: "letterbox_mode", label: "Contain letterbox", options: options([["ambient", "Ambient blur"], ["neutral", "Neutral"], ["solid", "Solid"]]) } },
      { icon: "star", title: "Featured favorite tiles", description: "Give favorites larger tiles in Mosaic mode.", keywords: "featured 2x2 favorites", control: { kind: "toggle", key: "featured_favorites", label: "Featured favorite tiles" } },
      { icon: "gif", title: "Animated GIF playback", description: "Choose when GIFs animate in the grid.", keywords: "gif animation performance", control: { kind: "segment", key: "gif_playback", label: "Animated GIF playback", options: options([["always", "Always"], ["hover", "On hover"], ["never", "Never"]]) } },
      { icon: "play", title: "Hover preview", description: "Show an enlarged preview after hovering over a tile.", keywords: "preview popup hover delay", control: { kind: "toggle", key: "hover_preview", label: "Hover preview" } },
      { icon: "clock", title: "Hover preview delay", description: "Delay before the enlarged preview appears.", keywords: "preview delay", control: { kind: "slider", key: "hover_preview_delay_ms", label: "Hover preview delay", min: 200, max: 1400, step: 50, unit: "ms" } },
    ],
    copy: [
      { icon: "copy", title: "Default click action", description: "Choose what clicking or pressing Enter copies.", keywords: "clipboard image file click enter", control: { kind: "segment", key: "default_click_action", label: "Default click action", options: options([["copy_image", "Copy image"], ["copy_file", "Copy as file"]]) } },
      { icon: "image", title: "Copy quality", description: "Compact resizes static images for faster pasting.", keywords: "resize discord slack quality compact original", control: { kind: "segment", key: "copy_quality", label: "Copy quality", options: options([["original", "Original"], ["compact", "Compact"]]) } },
      { icon: "options", title: "Compact max edge", description: "Maximum pixel dimension for Compact copy quality.", keywords: "480 720 1080 resolution resize", control: { kind: "select", key: "compact_max_edge", label: "Compact max edge", options: options([["480", "480px"], ["720", "720px"], ["1080", "1080px"]]) } },
      { icon: "dismiss", title: "Copy and close", description: "Hide the picker immediately after copying.", keywords: "auto close hide after copy", control: { kind: "toggle", key: "copy_and_close", label: "Copy and close" } },
      { icon: "paste", title: "Paste-to-add", description: "Save clipboard images directly into your library with Ctrl+V.", keywords: "paste ctrl+v import screenshot", control: { kind: "toggle", key: "paste_to_add", label: "Paste-to-add from clipboard" } },
      { icon: "file", title: "Multi-select copy behavior", description: "Ctrl+Click or Shift+Click multiple reactions, then press Enter to copy them as Windows file drop entries.", keywords: "multi select bulk files" },
    ],
    shortcuts: [
      { icon: "clock", title: "Hold-Space preview delay", description: "Delay before Space or F3 opens the full-size preview.", keywords: "space f3 preview delay", control: { kind: "slider", key: "hold_preview_delay_ms", label: "Hold-Space preview delay", min: 0, max: 800, step: 50, unit: "ms" } },
    ],
    widget: [
      { icon: "sun", title: "Widget opacity", description: "How translucent the floating widget is.", keywords: "widget opacity transparency", control: { kind: "slider", key: "widget_opacity", label: "Widget opacity", min: 20, max: 100, step: 1, unit: "%" } },
      { icon: "image", title: "Widget scale", description: "Size of the floating widget button.", keywords: "widget scale size", control: { kind: "slider", key: "widget_scale", label: "Widget scale", min: 50, max: 200, step: 1, unit: "%" } },
      { icon: "options", title: "Widget position", description: "Choose the screen corner for the widget.", keywords: "widget position corner screen edge", control: { kind: "select", key: "widget_position", label: "Widget position", options: options([["bottom-right", "Bottom-right"], ["bottom-left", "Bottom-left"], ["top-right", "Top-right"], ["top-left", "Top-left"]]) } },
    ],
    autotag: [
      { icon: "image", title: "Auto-tagging", description: "Suggest tags for reactions based on image properties.", keywords: "auto tag ml image classification", control: { kind: "toggle", key: "auto_tag_enabled", label: "Enable auto-tagging" } },
      { icon: "folderAdd", title: "Tag on import", description: "Suggest tags when new reactions are imported.", keywords: "auto tag import", control: { kind: "toggle", key: "auto_tag_on_import", label: "Tag on import" } },
      { icon: "sun", title: "Confidence threshold", description: "Minimum confidence required to suggest a tag.", keywords: "confidence threshold auto tag", control: { kind: "slider", key: "auto_tag_confidence", label: "Confidence threshold", min: 0, max: 100, step: 1, unit: "%" } },
    ],
    advanced: [
      { icon: "update", title: "Automatic update checks", description: "Check for updates silently in the background.", keywords: "updates auto check release", control: { kind: "toggle", key: "auto_check_updates", label: "Automatic update checks" } },
    ],
    about: [],
  };

  let preferences = $state<Preferences>(store.get().preferences);
  let category = $state<SettingsCategory>(store.get().settingsCategory);
  let query = $state(store.get().settingsQuery);
  const normalizedQuery = $derived(query.trim().toLowerCase());
  const extraSearchTerms: Record<SettingsCategory, string> = {
    general: "start with windows autostart startup login boot",
    appearance: "custom accent color picker",
    library: "reaction library folders supported formats png jpg jpeg webp gif extensions add remove rename path",
    grid: "",
    copy: "",
    shortcuts: "global shortcut hotkey keybind cheat sheet navigation change record",
    widget: "floating widget enable floating overlay controls show hide immediately",
    autotag: "auto-tag actions tag all untagged reactions",
    advanced: "thumbnail cache rebuild clear webp maintenance folders usage history reset window size config diagnostics scan time stats version indexed images enabled folders last scan",
    about: "app version github license credits update download install check for updates retry up to date",
  };
  const visibleCards = $derived.by(() => {
    const search = query.trim().toLowerCase();
    const groups = search
      ? SETTINGS_CATEGORIES.map((item) => ({ category: item.id, label: item.label }))
      : [{ category, label: SETTINGS_CATEGORIES.find((item) => item.id === category)?.label ?? "" }];
    return groups.map((group) => ({
      ...group,
      cards: cards[group.category].filter((card) =>
        !search || `${card.title} ${card.description} ${card.keywords}`.toLowerCase().includes(search),
      ),
    })).filter((group) =>
      group.cards.length > 0 ||
      !search ||
      extraSearchTerms[group.category].includes(search),
    );
  });

  onMount(() =>
    store.subscribe((state, previous) => {
      if (state.preferences !== previous.preferences) preferences = state.preferences;
      if (state.settingsCategory !== previous.settingsCategory) category = state.settingsCategory;
      if (state.settingsQuery !== previous.settingsQuery) query = state.settingsQuery;
    }),
  );

  function getValue(key: PreferenceKey): string | number | boolean {
    return preferences[key] as string | number | boolean;
  }

  function sliderPercent(value: number, min: number, max: number): number {
    return ((value - min) / (max - min)) * 100;
  }

  function updateSliderFill(event: Event, min: number, max: number) {
    const input = event.currentTarget as HTMLInputElement;
    input.style.setProperty(
      "--slider-pct",
      `${sliderPercent(Number(input.value), min, max)}%`,
    );
  }

  async function changeValue(key: PreferenceKey, value: string | number | boolean) {
    try {
      const nextValue = key === "compact_max_edge" && typeof value === "string" ? Number(value) : value;
      await updateSettingsPreferences({ [key]: nextValue } as Partial<Preferences>);
    } catch (error) {
      showToast(`Couldn't save ${key}: ${error}`, true);
    }
  }
</script>

<main id="settings-content" class="settings-content" tabindex="-1">
  <div class="indev-banner">
    <span data-icon="warning">{@html renderIcon("warning")}</span>
    <strong>Development build (indev branch)</strong>
    <span>This is an in-development branch. Bugs are expected — features may be incomplete or unstable.</span>
  </div>
  {#each visibleCards as group (group.category)}
    <h2 class="settings-cat-heading">{group.label}</h2>
    {#if group.cards.length > 0}
      <div class="settings-group">
        {#each group.cards as card, cardIndex (`${group.category}:${card.title}`)}
          <section
            class="settings-card"
            data-search-text="{card.title} {card.description} {card.keywords}"
            style={`--stagger-i:${Math.min(cardIndex, 12)}`}
          >
            <div class="settings-card-row">
          <span class="settings-card-icon">{@html renderIcon(card.icon)}</span>
          <div class="settings-card-text">
            <h3>{card.title}</h3>
            <p>{card.description}</p>
          </div>
          {#if card.control}
            {@const control = card.control}
            <div class="settings-card-control">
            {#if control.kind === "toggle"}
              <label class="switch">
                <input type="checkbox" aria-label={control.label} checked={Boolean(getValue(control.key))}
                  onchange={(event) => void changeValue(control.key, event.currentTarget.checked)} />
                <span class="slider"></span>
              </label>
            {:else if control.kind === "segment"}
              <div class="segmented" role="group" aria-label={control.label}>
                {#each control.options as option}
                  <button type="button" class="seg-btn" class:active={String(getValue(control.key)) === option.value}
                    aria-pressed={String(getValue(control.key)) === option.value}
                    onclick={() => void changeValue(control.key, option.value)}>{option.label}</button>
                {/each}
              </div>
            {:else if control.kind === "select"}
              <select class="fluent-select" aria-label={control.label} value={String(getValue(control.key))}
                onchange={(event) => void changeValue(control.key, event.currentTarget.value)}>
                {#each control.options as option}
                  <option value={option.value}>{option.label}</option>
                {/each}
              </select>
            {:else}
              <div class="slider-control">
                <input type="range" class="fluent-slider" aria-label={control.label}
                  min={control.min} max={control.max} step={control.step}
                  value={Number(getValue(control.key))}
                  style={`--slider-pct: ${sliderPercent(Number(getValue(control.key)), control.min, control.max)}%`}
                  oninput={(event) => updateSliderFill(event, control.min, control.max)}
                  onchange={(event) => void changeValue(control.key, Number(event.currentTarget.value))} />
                <span class="slider-value">{Number(getValue(control.key)) === 0 ? "Instant" : `${getValue(control.key)}${control.unit}`}</span>
              </div>
              {/if}
            </div>
          {/if}
            </div>
          </section>
        {/each}
      </div>
    {/if}
    <SettingsExtras category={group.category} query={normalizedQuery} />
  {/each}
  {#if visibleCards.length === 0}
    <div class="settings-empty">No settings match "{query}".</div>
  {/if}
</main>
