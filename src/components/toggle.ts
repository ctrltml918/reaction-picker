export function createToggle(
  checked: boolean,
  ariaLabel: string,
  onChange: (next: boolean) => void
): HTMLLabelElement {
  const wrap = document.createElement("label");
  wrap.className = "switch";

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.setAttribute("aria-label", ariaLabel);
  input.onchange = () => onChange(input.checked);

  const slider = document.createElement("span");
  slider.className = "slider";

  wrap.append(input, slider);
  return wrap;
}
