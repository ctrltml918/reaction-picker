import { renderIcon } from "../icons";

let stackEl: HTMLElement | null = null;

function getStack(): HTMLElement {
  if (!stackEl) {
    stackEl = document.getElementById("toast-stack");
  }
  if (!stackEl) {
    stackEl = document.createElement("div");
    stackEl.id = "toast-stack";
    stackEl.className = "toast-stack";
    stackEl.setAttribute("role", "status");
    stackEl.setAttribute("aria-live", "polite");
    document.body.appendChild(stackEl);
  }
  return stackEl;
}

export function showToast(message: string, isErr = false) {
  const stack = getStack();
  const item = document.createElement("div");
  item.className = "toast" + (isErr ? " err" : "");
  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.innerHTML = renderIcon(isErr ? "warning" : "info", false);
  const text = document.createElement("span");
  text.textContent = message;
  item.append(icon, text);
  stack.appendChild(item);

  while (stack.children.length > 4) {
    stack.firstElementChild?.remove();
  }

  window.setTimeout(() => {
    item.classList.add("leaving");
    window.setTimeout(() => item.remove(), 180);
  }, 2400);
}
