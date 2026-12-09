import { renderIcon } from "../icons";

let backdropEl: HTMLElement | null = null;
let formEl: HTMLFormElement | null = null;
let titleEl: HTMLElement | null = null;
let descEl: HTMLElement | null = null;
let tagsWrapEl: HTMLElement | null = null;
let inputEl: HTMLInputElement | null = null;
let textareaEl: HTMLTextAreaElement | null = null;
let bodySlotEl: HTMLElement | null = null;
let errEl: HTMLElement | null = null;
let cancelBtn: HTMLButtonElement | null = null;
let saveBtn: HTMLButtonElement | null = null;

let submitHandler: ((val: string) => Promise<void>) | null = null;
let onCloseFocus: (() => void) | null = null;
let draftTags: string[] = [];

function ensureDialog() {
  if (backdropEl) return;
  backdropEl = document.getElementById("modal-backdrop")!;
  formEl = document.getElementById("modal-form") as HTMLFormElement;
  titleEl = document.getElementById("modal-title")!;
  descEl = document.getElementById("modal-desc")!;
  tagsWrapEl = document.getElementById("modal-tags-list")!;
  inputEl = document.getElementById("modal-input") as HTMLInputElement;
  textareaEl = document.getElementById("modal-textarea") as HTMLTextAreaElement;
  bodySlotEl = document.getElementById("modal-body-slot")!;
  errEl = document.getElementById("modal-err")!;
  cancelBtn = document.getElementById("modal-cancel") as HTMLButtonElement;
  saveBtn = document.getElementById("modal-save") as HTMLButtonElement;

  cancelBtn.onclick = () => closeModal();
  backdropEl.onclick = (ev) => {
    if (ev.target === backdropEl) closeModal();
  };
  formEl.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!submitHandler) {
      closeModal();
      return;
    }
    if (errEl) errEl.textContent = "";
    try {
      const value = textareaEl && !textareaEl.hidden ? textareaEl.value : inputEl?.value ?? "";
      await submitHandler(value);
      closeModal();
    } catch (err) {
      if (errEl) errEl.textContent = String(err);
    }
  };

  // Escape key closes modal
  backdropEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
    }
  });
}

export function isModalOpen(): boolean {
  return Boolean(backdropEl && !backdropEl.hidden);
}

export function closeModal() {
  ensureDialog();
  backdropEl!.hidden = true;
  submitHandler = null;
  if (errEl) errEl.textContent = "";
  bodySlotEl?.replaceChildren();
  if (bodySlotEl) bodySlotEl.hidden = true;
  if (textareaEl) textareaEl.hidden = true;
  if (inputEl) inputEl.hidden = false;
  if (saveBtn) saveBtn.hidden = false;
  if (cancelBtn) cancelBtn.textContent = "Cancel";
  onCloseFocus?.();
}

export function setModalCloseFocus(cb: () => void) {
  onCloseFocus = cb;
}

function renderDraftTags() {
  ensureDialog();
  if (!tagsWrapEl) return;
  if (draftTags.length === 0) {
    tagsWrapEl.hidden = true;
    tagsWrapEl.replaceChildren();
    return;
  }
  tagsWrapEl.hidden = false;
  const pills = draftTags.map((tag) => {
    const pill = document.createElement("span");
    pill.className = "modal-tag";
    pill.textContent = `#${tag}`;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.setAttribute("aria-label", `Remove ${tag}`);
    rm.innerHTML = renderIcon("x", false);
    rm.onclick = () => {
      draftTags = draftTags.filter((t) => t !== tag);
      renderDraftTags();
    };
    pill.appendChild(rm);
    return pill;
  });
  tagsWrapEl.replaceChildren(...pills);
}

export function openInputModal(opts: {
  title: string;
  desc: string;
  initialValue?: string;
  placeholder?: string;
  selectAll?: boolean;
  saveLabel?: string;
  onSubmit: (value: string) => Promise<void>;
}) {
  ensureDialog();
  titleEl!.textContent = opts.title;
  descEl!.textContent = opts.desc;
  tagsWrapEl!.hidden = true;
  bodySlotEl!.hidden = true;
  textareaEl!.hidden = true;
  inputEl!.hidden = false;
  saveBtn!.hidden = false;
  saveBtn!.textContent = opts.saveLabel ?? "Save";
  cancelBtn!.textContent = "Cancel";
  inputEl!.value = opts.initialValue ?? "";
  inputEl!.placeholder = opts.placeholder ?? "";
  errEl!.textContent = "";
  backdropEl!.hidden = false;
  inputEl!.focus();
  if (opts.selectAll) inputEl!.select();
  submitHandler = opts.onSubmit;
}

export function openTagsModal(opts: {
  name: string;
  tags: string[];
  onSave: (combinedTags: string[]) => Promise<void>;
}) {
  ensureDialog();
  titleEl!.textContent = "Edit tags";
  descEl!.textContent = `Add comma-separated tags for "${opts.name}". Search with #tag.`;
  draftTags = [...opts.tags];
  renderDraftTags();
  bodySlotEl!.hidden = true;
  textareaEl!.hidden = true;
  inputEl!.hidden = false;
  saveBtn!.hidden = false;
  saveBtn!.textContent = "Save";
  cancelBtn!.textContent = "Cancel";
  inputEl!.value = "";
  inputEl!.placeholder = "e.g. angry, cat, blush";
  errEl!.textContent = "";
  backdropEl!.hidden = false;
  inputEl!.focus();

  submitHandler = async (val) => {
    const extra = val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await opts.onSave([...draftTags, ...extra]);
  };
}

export function openJsonImportModal(opts: {
  onImport: (json: string) => Promise<void>;
}) {
  ensureDialog();
  titleEl!.textContent = "Import settings JSON";
  descEl!.textContent = "Paste exported settings JSON below to restore preferences and library configuration.";
  tagsWrapEl!.hidden = true;
  bodySlotEl!.hidden = true;
  inputEl!.hidden = true;
  textareaEl!.hidden = false;
  textareaEl!.value = "";
  textareaEl!.placeholder = '{ "schema_version": 2, ... }';
  saveBtn!.hidden = false;
  saveBtn!.textContent = "Import";
  cancelBtn!.textContent = "Cancel";
  errEl!.textContent = "";
  backdropEl!.hidden = false;
  textareaEl!.focus();
  submitHandler = opts.onImport;
}

export function openShortcutsCheatSheet() {
  ensureDialog();
  titleEl!.textContent = "Keyboard shortcuts";
  descEl!.textContent = "Navigate and copy reactions without touching the mouse.";
  tagsWrapEl!.hidden = true;
  inputEl!.hidden = true;
  textareaEl!.hidden = true;
  saveBtn!.hidden = true;
  cancelBtn!.textContent = "Close";
  errEl!.textContent = "";

  const rows: Array<[string, string]> = [
    ["Arrow keys", "Move selection spatially"],
    ["Enter", "Copy highlighted reaction (or selected files)"],
    ["Shift + Enter", "Copy highlighted reaction as file"],
    ["Ctrl + D", "Toggle favorite"],
    ["Space / F3", "Hold to preview full-size image"],
    ["Ctrl + Click", "Add or remove from multi-selection"],
    ["Shift + Click", "Select range"],
    ["Shift + F10 / Menu", "Open context menu"],
    ["Ctrl + V", "Paste image into active folder"],
    ["Ctrl + ,", "Open Settings"],
    ["?", "Show this cheat sheet"],
    ["Esc", "Clear selection/filters, or hide picker"],
  ];

  const list = document.createElement("div");
  list.className = "shortcut-sheet";
  for (const [key, label] of rows) {
    const row = document.createElement("div");
    row.className = "shortcut-row";
    const k = document.createElement("kbd");
    k.textContent = key;
    const d = document.createElement("span");
    d.textContent = label;
    row.append(d, k);
    list.appendChild(row);
  }

  bodySlotEl!.replaceChildren(list);
  bodySlotEl!.hidden = false;
  backdropEl!.hidden = false;
  cancelBtn!.focus();
  submitHandler = null;
}
