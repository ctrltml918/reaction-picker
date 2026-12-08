import { IconName, renderIcon } from "../icons";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: IconName;
};

export function createSegmented<T extends string>(
  options: Array<SegmentedOption<T>>,
  activeValue: T,
  ariaLabel: string,
  onChange: (value: T) => void
): HTMLElement {
  const group = document.createElement("div");
  group.className = "segmented";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", ariaLabel);

  const buttons = options.map((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "seg-btn" + (opt.value === activeValue ? " active" : "");
    btn.setAttribute("aria-pressed", String(opt.value === activeValue));
    if (opt.icon) {
      const ic = document.createElement("span");
      ic.className = "seg-icon";
      ic.innerHTML = renderIcon(opt.icon, opt.value === activeValue);
      btn.appendChild(ic);
    }
    const text = document.createElement("span");
    text.textContent = opt.label;
    btn.appendChild(text);

    btn.onclick = () => {
      for (const b of buttons) {
        const isCurrent = b === btn;
        b.classList.toggle("active", isCurrent);
        b.setAttribute("aria-pressed", String(isCurrent));
      }
      onChange(opt.value);
    };
    return btn;
  });

  group.replaceChildren(...buttons);
  return group;
}
