import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const iconsDir = path.join(root, "node_modules", "@fluentui", "svg-icons", "icons");
const outFile = path.join(root, "src", "icons.ts");

const ICON_MAP = {
  search: "search",
  x: "dismiss",
  dismiss: "dismiss",
  settings: "settings",
  sun: "weather_sunny",
  moon: "weather_moon",
  systemTheme: "dark_theme",
  sort: "arrow_sort",
  filter: "filter",
  chevronDown: "chevron_down",
  chevronRight: "chevron_right",
  chevronUp: "chevron_up",
  chevronLeft: "chevron_left",
  folder: "folder",
  folderOpen: "folder_open",
  folderAdd: "folder_add",
  image: "image",
  star: "star",
  tag: "tag",
  copy: "copy",
  file: "document",
  trash: "delete",
  edit: "edit",
  more: "more_horizontal",
  keyboard: "keyboard",
  back: "arrow_left",
  add: "add",
  checkmark: "checkmark",
  checkmarkCircle: "checkmark_circle",
  circle: "circle",
  gif: "gif",
  play: "play",
  grid: "grid",
  mosaic: "apps",
  justified: "layout_row_two",
  list: "list",
  refresh: "arrow_clockwise",
  pin: "pin",
  info: "info",
  warning: "warning",
  question: "question_circle",
  update: "arrow_download",
  externalLink: "open",
  upload: "arrow_upload",
  paste: "clipboard_paste",
  color: "color",
  desktop: "desktop",
  options: "options",
  wrench: "wrench_screwdriver",
  clock: "clock",
  arrowUp: "arrow_up",
  arrowDown: "arrow_down",
  exportIcon: "arrow_export",
  importIcon: "arrow_import",
  reset: "arrow_reset",
  broom: "broom",
  sidebar: "panel_left",
};

function extractInner(svgContent) {
  const match = svgContent.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  if (!match) throw new Error("Invalid SVG format");
  return match[1].trim();
}

const entries = {};
for (const [key, fluentName] of Object.entries(ICON_MAP)) {
  const regPath = path.join(iconsDir, `${fluentName}_20_regular.svg`);
  const filPath = path.join(iconsDir, `${fluentName}_20_filled.svg`);
  if (!fs.existsSync(regPath)) {
    throw new Error(`Missing regular icon: ${regPath}`);
  }
  const regular = extractInner(fs.readFileSync(regPath, "utf8"));
  const filled = fs.existsSync(filPath)
    ? extractInner(fs.readFileSync(filPath, "utf8"))
    : regular;
  entries[key] = { regular, filled };
}

const lines = [
  "// Auto-generated from @fluentui/svg-icons by scripts/gen-icons.mjs. Do not hand-edit.",
  "",
  "export type IconEntry = { regular: string; filled: string };",
  "",
  "const wrap = (body: string, cls = \"icon\") =>",
  "  `<svg class=\"${cls}\" viewBox=\"0 0 20 20\" fill=\"currentColor\" aria-hidden=\"true\">${body}</svg>`;",
  "",
  "export const iconBodies = {",
];

for (const [key, { regular, filled }] of Object.entries(entries)) {
  lines.push(
    `  ${key}: { regular: ${JSON.stringify(regular)}, filled: ${JSON.stringify(filled)} },`
  );
}

lines.push("} as const;");
lines.push("");
lines.push("export type IconName = keyof typeof iconBodies;");
lines.push("");
lines.push("export function renderIcon(name: IconName, filled = false, cls = \"icon\"): string {");
lines.push("  const entry = iconBodies[name];");
lines.push("  return wrap(filled ? entry.filled : entry.regular, cls);");
lines.push("}");
lines.push("");
lines.push("export const icons: Record<IconName, string> = Object.fromEntries(");
lines.push("  (Object.keys(iconBodies) as IconName[]).map((name) => [name, renderIcon(name, false)])");
lines.push(") as Record<IconName, string>;");
lines.push("");
lines.push("export function setIcon(el: Element, name: IconName, filled = false) {");
lines.push("  const existing = el.querySelector(\":scope > svg.icon\");");
lines.push("  const markup = renderIcon(name, filled);");
lines.push("  if (existing) {");
lines.push("    existing.outerHTML = markup;");
lines.push("  } else {");
lines.push("    el.insertAdjacentHTML(\"afterbegin\", markup);");
lines.push("  }");
lines.push("  if (el instanceof HTMLElement) {");
lines.push("    el.dataset.icon = name;");
lines.push("    el.dataset.iconFilled = filled ? \"1\" : \"0\";");
lines.push("  }");
lines.push("}");
lines.push("");
lines.push("export function hydrateIcons(root: ParentNode = document) {");
lines.push("  root.querySelectorAll<HTMLElement>(\"[data-icon]\").forEach((el) => {");
lines.push("    const name = el.dataset.icon as IconName;");
lines.push("    if (!(name in iconBodies)) return;");
lines.push("    const filled = el.dataset.iconFilled === \"1\";");
lines.push("    setIcon(el, name, filled);");
lines.push("  });");
lines.push("}");
lines.push("");

fs.writeFileSync(outFile, lines.join("\n"), "utf8");
console.log(`Generated ${Object.keys(entries).length} Fluent icons -> ${outFile}`);
