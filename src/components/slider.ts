export function createSlider(opts: {
  min: number;
  max: number;
  step?: number;
  value: number;
  ariaLabel: string;
  formatValue?: (val: number) => string;
  onInput?: (val: number) => void;
  onChange: (val: number) => void;
}): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fluent-slider-wrap";

  const input = document.createElement("input");
  input.type = "range";
  input.className = "fluent-slider";
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step ?? 1);
  input.value = String(opts.value);
  input.setAttribute("aria-label", opts.ariaLabel);

  const readout = document.createElement("span");
  readout.className = "slider-value";
  const fmt = opts.formatValue ?? ((v: number) => String(v));
  readout.textContent = fmt(opts.value);

  const syncTrack = (val: number) => {
    const pct = ((val - opts.min) / Math.max(1, opts.max - opts.min)) * 100;
    input.style.setProperty("--slider-pct", `${pct}%`);
    readout.textContent = fmt(val);
  };
  syncTrack(opts.value);

  input.oninput = () => {
    const v = Number(input.value);
    syncTrack(v);
    opts.onInput?.(v);
  };
  input.onchange = () => {
    const v = Number(input.value);
    syncTrack(v);
    opts.onChange(v);
  };

  wrap.append(input, readout);
  return wrap;
}
