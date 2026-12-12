/** @vitest-environment jsdom */

// @ts-expect-error Node types are intentionally not included in this project.
import { readFileSync, readdirSync } from "node:fs";
// @ts-expect-error Node types are intentionally not included in this project.
import { join } from "node:path";
// @ts-expect-error Node types are intentionally not included in this project.
import { cwd } from "node:process";
import { describe, expect, it } from "vitest";

// Vitest runs with its root set to the project root, so `src/styles` resolves
// relative to the current working directory.
const STYLES_DIR = join(cwd(), "src", "styles");

const cssFiles: string[] = (readdirSync(STYLES_DIR) as string[])
  .filter((f: string) => f.endsWith(".css"))
  .sort();

const cssSources = new Map<string, string>(
  cssFiles.map((f: string) => [f, readFileSync(join(STYLES_DIR, f), "utf8")]),
);

/**
 * Custom properties that are intentionally supplied at runtime by the
 * frontend rather than declared in a stylesheet.
 */
const RUNTIME_PROVIDED = new Set(["--slider-pct"]);

describe("Stylesheet integrity", () => {
  it("ships at least one stylesheet", () => {
    expect(cssFiles.length).toBeGreaterThan(0);
  });

  it("contains no NUL bytes (guards against UTF-16 blocks spliced into CSS)", () => {
    for (const name of cssFiles) {
      const raw = readFileSync(join(STYLES_DIR, name));
      expect(
        raw.includes(0),
        `${name} contains NUL bytes — the file was written with the wrong encoding`,
      ).toBe(false);
    }
  });

  it("decodes as valid UTF-8 without replacement characters", () => {
    for (const [name, source] of cssSources) {
      // A UTF-16LE block read as UTF-8 yields U+FFFD replacement characters.
      expect(
        source.includes("\uFFFD"),
        `${name} contains replacement characters — mixed encodings detected`,
      ).toBe(false);
    }
  });

  it("has balanced braces in every stylesheet", () => {
    for (const [name, source] of cssSources) {
      const opens = (source.match(/\{/g) ?? []).length;
      const closes = (source.match(/\}/g) ?? []).length;
      expect(opens, `${name} has unbalanced braces`).toBe(closes);
    }
  });

  it("defines every custom property it references", () => {
    const defined = new Set<string>();
    const referenced = new Map<string, Set<string>>();

    for (const [name, source] of cssSources) {
      for (const m of source.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
        defined.add(m[1]);
      }
      for (const m of source.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
        if (!referenced.has(m[1])) referenced.set(m[1], new Set());
        referenced.get(m[1])!.add(name);
      }
    }

    const missing = [...referenced.entries()]
      .filter(([token]) => !defined.has(token) && !RUNTIME_PROVIDED.has(token))
      .map(([token, files]) => `${token} (used in ${[...files].join(", ")})`);

    expect(
      missing,
      `Undefined CSS custom properties: ${missing.join("; ")}`,
    ).toEqual([]);
  });
});
