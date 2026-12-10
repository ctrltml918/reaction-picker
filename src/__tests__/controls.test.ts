/** @vitest-environment jsdom */

// @ts-expect-error Node types are intentionally not included in this project.
import { readFileSync } from "node:fs";
import { mount, tick, unmount } from "svelte";
import { describe, expect, it } from "vitest";
import { store } from "../core/store";
import { DEFAULT_PREFERENCES, Reaction } from "../core/types";
import { getDialog, isModalOpen, openInputModal, submitDialog } from "../components/dialog";
import { closeDropdown, openDropdown } from "../components/dropdown";
import ReactionGrid from "../views/picker/ReactionGrid.svelte";
import DropdownHost from "../components/DropdownHost.svelte";
import SettingsContent from "../views/settings/SettingsContent.svelte";

describe("Reaction card rendering", () => {
  it("renders the label and tags from Svelte state", () => {
    const previousPreferences = store.get().preferences;
    const reaction: Reaction = {
      name: "test-reaction",
      file_name: "test-reaction.png",
      root_path: "C:\\reactions",
      root_name: "Reactions",
      rel_dir: "",
      path: "C:\\reactions\\test-reaction.png",
      thumb_path: null,
      width: 100,
      height: 100,
      bytes: 1024,
      is_gif: false,
      favorite: false,
      last_used: null,
      use_count: 0,
      tags: ["test"],
    };

    store.set({
      shown: [reaction],
      sel: 0,
      preferences: {
        ...DEFAULT_PREFERENCES,
        show_badge_tags: true,
      },
    });

    const target = document.createElement("div");
    document.body.append(target);
    const component = mount(ReactionGrid, { target });
    expect(target.querySelector(".tile-label")?.textContent).toBe("test-reaction");
    expect(target.querySelector(".tile-tags")?.textContent).toContain("#test");
    unmount(component);
    target.remove();
    store.set({ shown: [], sel: 0, preferences: previousPreferences });
  });
});

describe("Svelte dialog state", () => {
  it("keeps a failed submission open and closes after success", async () => {
    let attempts = 0;
    openInputModal({
      title: "Test",
      desc: "Test dialog",
      onSubmit: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("invalid value");
      },
    });

    await submitDialog("value");
    expect(isModalOpen()).toBe(true);
    expect(getDialog()?.error).toContain("invalid value");

    await submitDialog("value");
    expect(isModalOpen()).toBe(false);
  });
});

describe("Svelte dropdown host", () => {
  it("renders a menu and closes it after selecting an item", async () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const host = mount(DropdownHost, { target: document.body });
    await tick();

    let selected = "";
    openDropdown(
      anchor,
      [{ type: "item", id: "sort-alpha", label: "A–Z" }],
      (id) => (selected = id),
    );
    await tick();

    expect(document.querySelector(".fluent-flyout")?.textContent).toContain("A–Z");
    document.querySelector<HTMLButtonElement>(".flyout-item")?.click();
    await tick();

    expect(selected).toBe("sort-alpha");
    expect(document.querySelector(".fluent-flyout")).toBeNull();
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
    closeDropdown();
    unmount(host);
    anchor.remove();
  });
});

describe("Svelte settings controls", () => {
  it("renders the selected settings category from preferences", () => {
    const previousState = store.get();
    const target = document.createElement("div");
    document.body.append(target);
    store.set({
      settingsCategory: "copy",
      settingsQuery: "",
      preferences: { ...DEFAULT_PREFERENCES },
    });

    const component = mount(SettingsContent, { target });
    expect(target.querySelector(".settings-cat-heading")?.textContent).toBe("Copy & Clipboard");
    expect(target.textContent).toContain("Default click action");
    expect(target.textContent).toContain("Copy image");

    unmount(component);
    target.remove();
    store.set({
      settingsCategory: previousState.settingsCategory,
      settingsQuery: previousState.settingsQuery,
      preferences: previousState.preferences,
    });
  });

  it("moves the slider track fill with the Surface opacity thumb", async () => {
    const previousState = store.get();
    const target = document.createElement("div");
    document.body.append(target);
    store.set({
      settingsCategory: "appearance",
      settingsQuery: "",
      preferences: { ...DEFAULT_PREFERENCES, backdrop_opacity: 75 },
    });

    const component = mount(SettingsContent, { target });
    await tick();
    const slider = target.querySelector<HTMLInputElement>(
      'input[aria-label="Surface opacity"]',
    )!;
    expect(Number.parseFloat(slider.style.getPropertyValue("--slider-pct"))).toBeCloseTo(
      ((75 - 30) / (100 - 30)) * 100,
    );

    slider.value = "90";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    expect(Number.parseFloat(slider.style.getPropertyValue("--slider-pct"))).toBeCloseTo(
      ((90 - 30) / (100 - 30)) * 100,
    );

    unmount(component);
    target.remove();
    store.set({
      settingsCategory: previousState.settingsCategory,
      settingsQuery: previousState.settingsQuery,
      preferences: previousState.preferences,
    });
  });

  it("renders custom settings actions and searches across Svelte categories", async () => {
    const previousState = store.get();
    const target = document.createElement("div");
    document.body.append(target);
    store.set({
      settingsCategory: "general",
      settingsQuery: "",
      preferences: { ...DEFAULT_PREFERENCES },
    });

    const component = mount(SettingsContent, { target });
    await tick();
    expect(target.textContent).toContain("Start with Windows");
    expect(target.querySelector("#legacy-settings-content")).toBeNull();

    store.set({ settingsQuery: "global shortcut" });
    await tick();
    expect(target.textContent).toContain("Global shortcut");
    expect(target.textContent).toContain("Shortcuts");

    unmount(component);
    target.remove();
    store.set({
      settingsCategory: previousState.settingsCategory,
      settingsQuery: previousState.settingsQuery,
      preferences: previousState.preferences,
    });
  });
});

describe("Search input spacing", () => {
  it("reserves icon and clear-button space and keeps the command-bar height", () => {
    const controlsCss = readFileSync("src/styles/controls.css", "utf8");
    const pickerCss = readFileSync("src/styles/picker.css", "utf8");
    document.head.innerHTML = "";
    document.body.innerHTML = `
      <header class="command-row">
        <div class="search">
          <span class="search-icon"><svg class="icon"></svg></span>
          <input type="text">
          <button class="clear-btn" type="button"></button>
        </div>
      </header>
    `;
    const style = document.createElement("style");
    style.textContent = `:root { --icon: 16px; --control-h: 32px; }${controlsCss}${pickerCss}`;
    document.head.append(style);

    const input = document.querySelector("input")!;
    const icon = document.querySelector(".search-icon")!;
    const clearButton = document.querySelector(".clear-btn")!;
    const inputStyle = getComputedStyle(input);
    const iconStyle = getComputedStyle(icon);
    const iconGraphicStyle = getComputedStyle(icon.firstElementChild!);
    const clearButtonStyle = getComputedStyle(clearButton);

    expect(Number.parseFloat(inputStyle.paddingLeft)).toBeGreaterThanOrEqual(
      Number.parseFloat(iconStyle.left) +
        Number.parseFloat(iconGraphicStyle.width) +
        8
    );
    expect(Number.parseFloat(inputStyle.paddingRight)).toBeGreaterThanOrEqual(
      Number.parseFloat(clearButtonStyle.right) +
        Number.parseFloat(clearButtonStyle.width) +
        4
    );
    expect(inputStyle.height).toBe("36px");
  });
});
