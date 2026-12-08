import { IconName, renderIcon } from "../icons";

export type SettingsCardOptions = {
  icon?: IconName;
  title: string;
  description?: string;
  control?: HTMLElement;
  footer?: HTMLElement;
  searchKeywords?: string;
  stacked?: boolean;
};

export function createSettingsCard(opts: SettingsCardOptions): HTMLElement {
  const card = document.createElement("section");
  card.className = "settings-card" + (opts.stacked ? " stacked" : "");
  card.dataset.searchText = [opts.title, opts.description ?? "", opts.searchKeywords ?? ""]
    .join(" ")
    .toLowerCase();

  const mainRow = document.createElement("div");
  mainRow.className = "settings-card-row";

  if (opts.icon) {
    const ic = document.createElement("span");
    ic.className = "settings-card-icon";
    ic.innerHTML = renderIcon(opts.icon, false);
    mainRow.appendChild(ic);
  }

  const text = document.createElement("div");
  text.className = "settings-card-text";
  const h = document.createElement("h3");
  h.textContent = opts.title;
  text.appendChild(h);
  if (opts.description) {
    const p = document.createElement("p");
    p.textContent = opts.description;
    text.appendChild(p);
  }
  mainRow.appendChild(text);

  if (opts.control) {
    const ctrlWrap = document.createElement("div");
    ctrlWrap.className = "settings-card-control";
    ctrlWrap.appendChild(opts.control);
    mainRow.appendChild(ctrlWrap);
  }

  card.appendChild(mainRow);

  if (opts.footer) {
    const foot = document.createElement("div");
    foot.className = "settings-card-footer";
    foot.appendChild(opts.footer);
    card.appendChild(foot);
  }

  return card;
}

export function createSettingsExpander(opts: {
  icon?: IconName;
  title: string;
  description?: string;
  headerControl?: HTMLElement;
  body: HTMLElement;
  expanded?: boolean;
  searchKeywords?: string;
}): HTMLElement {
  const wrap = document.createElement("section");
  wrap.className = "settings-expander";
  if (opts.expanded) wrap.classList.add("open");
  wrap.dataset.searchText = [opts.title, opts.description ?? "", opts.searchKeywords ?? ""]
    .join(" ")
    .toLowerCase();

  const headerBtn = document.createElement("div");
  headerBtn.className = "settings-expander-header";
  headerBtn.tabIndex = 0;
  headerBtn.setAttribute("role", "button");
  headerBtn.setAttribute("aria-expanded", String(Boolean(opts.expanded)));

  if (opts.icon) {
    const ic = document.createElement("span");
    ic.className = "settings-card-icon";
    ic.innerHTML = renderIcon(opts.icon, false);
    headerBtn.appendChild(ic);
  }

  const text = document.createElement("div");
  text.className = "settings-card-text";
  const h = document.createElement("h3");
  h.textContent = opts.title;
  text.appendChild(h);
  if (opts.description) {
    const p = document.createElement("p");
    p.textContent = opts.description;
    text.appendChild(p);
  }
  headerBtn.appendChild(text);

  if (opts.headerControl) {
    const hc = document.createElement("div");
    hc.className = "settings-card-control";
    hc.onclick = (e) => e.stopPropagation();
    hc.appendChild(opts.headerControl);
    headerBtn.appendChild(hc);
  }

  const chevron = document.createElement("span");
  chevron.className = "expander-chevron";
  chevron.innerHTML = renderIcon("chevronDown", false);
  headerBtn.appendChild(chevron);

  const bodyWrap = document.createElement("div");
  bodyWrap.className = "settings-expander-body";
  bodyWrap.hidden = !opts.expanded;
  bodyWrap.appendChild(opts.body);

  const toggle = () => {
    const next = Boolean(bodyWrap.hidden);
    bodyWrap.hidden = !next;
    wrap.classList.toggle("open", next);
    headerBtn.setAttribute("aria-expanded", String(next));
  };

  headerBtn.onclick = toggle;
  headerBtn.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  };

  wrap.append(headerBtn, bodyWrap);
  return wrap;
}

export function createSelect<T extends string>(
  options: Array<{ value: T; label: string }>,
  activeValue: T,
  ariaLabel: string,
  onChange: (value: T) => void
): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = "fluent-select";
  select.setAttribute("aria-label", ariaLabel);
  for (const opt of options) {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = opt.label;
    o.selected = opt.value === activeValue;
    select.appendChild(o);
  }
  select.onchange = () => onChange(select.value as T);
  return select;
}
