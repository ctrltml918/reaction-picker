export type DialogMode = "input" | "tags" | "json" | "shortcuts";

export type DialogState = {
  id: number;
  title: string;
  description: string;
  mode: DialogMode;
  initialValue: string;
  placeholder: string;
  saveLabel: string;
  cancelLabel: string;
  draftTags: string[];
  error: string;
  selectAll: boolean;
  submitting: boolean;
  onSubmit: (value: string) => Promise<void>;
  previousFocus: HTMLElement | null;
};

type DialogListener = (dialog: DialogState | null) => void;

const shortcutRows: Array<[string, string]> = [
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

let dialog: DialogState | null = null;
let nextDialogId = 0;
let onCloseFocus: (() => void) | null = null;
const listeners = new Set<DialogListener>();

function publish() {
  for (const listener of listeners) listener(dialog);
}

function open(next: DialogState) {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog = { ...next, id: ++nextDialogId, submitting: false, previousFocus };
  publish();
}

export function getDialog(): DialogState | null {
  return dialog;
}

export function subscribeToDialog(listener: DialogListener): () => void {
  listeners.add(listener);
  listener(dialog);
  return () => listeners.delete(listener);
}

export function isModalOpen(): boolean {
  return dialog !== null;
}

export function closeModal() {
  if (!dialog) return;
  const previousFocus = dialog.previousFocus;
  dialog = null;
  publish();
  if (previousFocus && document.contains(previousFocus)) {
    previousFocus.focus();
  } else {
    onCloseFocus?.();
  }
}

export function setModalCloseFocus(callback: () => void) {
  onCloseFocus = callback;
}

export async function submitDialog(value: string) {
  if (!dialog || dialog.mode === "shortcuts" || dialog.submitting) return;
  const activeId = dialog.id;
  const activeDialog = dialog;
  dialog = { ...activeDialog, error: "", submitting: true };
  publish();
  try {
    await activeDialog.onSubmit(value);
    if (dialog?.id === activeId) closeModal();
  } catch (error) {
    if (dialog?.id === activeId) {
      dialog = { ...dialog, error: String(error), submitting: false };
      publish();
    }
  }
}

export function removeDraftTag(index: number) {
  if (!dialog || dialog.mode !== "tags") return;
  dialog = { ...dialog, draftTags: dialog.draftTags.filter((_, i) => i !== index) };
  publish();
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
  open({
    id: 0,
    title: opts.title,
    description: opts.desc,
    mode: "input",
    initialValue: opts.initialValue ?? "",
    placeholder: opts.placeholder ?? "",
    saveLabel: opts.saveLabel ?? "Save",
    cancelLabel: "Cancel",
    draftTags: [],
    error: "",
    selectAll: Boolean(opts.selectAll),
    submitting: false,
    previousFocus: null,
    onSubmit: opts.onSubmit,
  });
}

export function openTagsModal(opts: {
  name: string;
  tags: string[];
  onSave: (combinedTags: string[]) => Promise<void>;
}) {
  open({
    id: 0,
    title: "Edit tags",
    description: 'Add comma-separated tags for "' + opts.name + '". Search with #tag.',
    mode: "tags",
    initialValue: "",
    placeholder: "e.g. angry, cat, blush",
    saveLabel: "Save",
    cancelLabel: "Cancel",
    draftTags: [...opts.tags],
    error: "",
    selectAll: false,
    submitting: false,
    previousFocus: null,
    onSubmit: async (value) => {
      const extra = value.split(",").map((tag) => tag.trim()).filter(Boolean);
      await opts.onSave([...dialog?.draftTags ?? [], ...extra]);
    },
  });
}

export function openJsonImportModal(opts: {
  onImport: (json: string) => Promise<void>;
}) {
  open({
    id: 0,
    title: "Import settings JSON",
    description: "Paste exported settings JSON below to restore preferences and library configuration.",
    mode: "json",
    initialValue: "",
    placeholder: '{ "schema_version": 2, ... }',
    saveLabel: "Import",
    cancelLabel: "Cancel",
    draftTags: [],
    error: "",
    selectAll: false,
    submitting: false,
    previousFocus: null,
    onSubmit: opts.onImport,
  });
}

export function openShortcutsCheatSheet() {
  open({
    id: 0,
    title: "Keyboard shortcuts",
    description: "Navigate and copy reactions without touching the mouse.",
    mode: "shortcuts",
    initialValue: "",
    placeholder: "",
    saveLabel: "",
    cancelLabel: "Close",
    draftTags: [],
    error: "",
    selectAll: false,
    submitting: false,
    previousFocus: null,
    onSubmit: async () => {},
  });
}

export { shortcutRows };