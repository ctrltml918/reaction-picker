export type ToastItem = {
  id: number;
  message: string;
  isError: boolean;
  leaving: boolean;
};

type ToastListener = (items: ToastItem[]) => void;

let nextId = 0;
let items: ToastItem[] = [];
const listeners = new Set<ToastListener>();

function publish() {
  for (const listener of listeners) listener(items);
}

export function getToasts(): ToastItem[] {
  return items;
}

export function subscribeToToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener(items);
  return () => listeners.delete(listener);
}

export function showToast(message: string, isError = false) {
  const toast: ToastItem = {
    id: ++nextId,
    message,
    isError,
    leaving: false,
  };
  items = [...items, toast].slice(-4);
  publish();

  window.setTimeout(() => {
    items = items.map((item) => item.id === toast.id ? { ...item, leaving: true } : item);
    publish();
    window.setTimeout(() => {
      items = items.filter((item) => item.id !== toast.id);
      publish();
    }, 180);
  }, 2400);
}
