let tipEl: HTMLElement | null = null;
let showTimer: number | undefined;
let activeTarget: HTMLElement | null = null;

function ensureTip(): HTMLElement {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.id = "fluent-tooltip";
    tipEl.className = "fluent-tooltip";
    tipEl.setAttribute("role", "tooltip");
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

export function hideTooltip() {
  if (showTimer !== undefined) {
    window.clearTimeout(showTimer);
    showTimer = undefined;
  }
  activeTarget = null;
  if (tipEl) tipEl.hidden = true;
}

function positionTooltip(target: HTMLElement, tip: HTMLElement) {
  const rect = target.getBoundingClientRect();
  tip.hidden = false;
  const tipRect = tip.getBoundingClientRect();
  const margin = 8;

  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

  let top = rect.bottom + 6;
  if (top + tipRect.height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - tipRect.height - 6);
  }

  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

export function setTooltip(el: HTMLElement, text: string | null) {
  el.removeAttribute("title");
  if (!text) {
    delete el.dataset.tooltip;
  } else {
    el.dataset.tooltip = text;
  }
}

export function initTooltips() {
  const findTarget = (node: EventTarget | null): HTMLElement | null => {
    if (!(node instanceof Element)) return null;
    const el = node.closest<HTMLElement>("[data-tooltip]");
    return el?.dataset.tooltip ? el : null;
  };

  document.addEventListener("pointerenter", (ev) => {
    const target = findTarget(ev.target);
    if (!target) return;
    if (activeTarget === target) return;
    hideTooltip();
    activeTarget = target;
    showTimer = window.setTimeout(() => {
      if (activeTarget !== target || !target.isConnected) return;
      const text = target.dataset.tooltip;
      if (!text) return;
      const tip = ensureTip();
      tip.textContent = text;
      positionTooltip(target, tip);
    }, 800);
  }, true);

  document.addEventListener("pointerleave", (ev) => {
    const target = findTarget(ev.target);
    if (target && target === activeTarget) {
      hideTooltip();
    }
  }, true);

  document.addEventListener("pointerdown", hideTooltip, true);
  window.addEventListener("blur", hideTooltip);
}
