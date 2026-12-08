/** @vitest-environment jsdom */

// @ts-expect-error Node types are intentionally not included in this project.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
