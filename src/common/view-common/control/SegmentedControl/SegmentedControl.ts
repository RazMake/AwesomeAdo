/** One selectable mode inside a header segmented control. */
export interface SegmentedOption<T extends string> {
  /** Machine value handed back to `onChange` and placed on `data-value`. */
  value: T;
  /** Short visible text shown inside the segment pill. */
  label: string;
  /** Tooltip and accessible name explaining what picking this mode does. */
  title: string;
  /**
   * True for modes that actively narrow or override the default view: selecting an emphasized
   * segment fills it with the theme's communication color and tints the outer frame border so a
   * narrowed board can never be mistaken for the default one.
   */
  emphasized?: boolean;
}

/** Configuration for a themed header segmented control. */
export interface SegmentedControlOptions<T extends string> {
  /** Root class name the owning view finds and styles the control by. */
  className: string;
  /** Accessible group name announced by assistive technology. */
  ariaLabel: string;
  /**
   * Optional quiet leading subject label (e.g. `"Done"` or `"Completed"`), separated from the
   * segments by a hairline divider so the segments themselves stay short without repeating it.
   */
  prefix?: string;
  /** Ordered choices rendered left to right. */
  options: readonly SegmentedOption<T>[];
  /** The initially selected option value. */
  value: T;
  /** Called whenever the user picks a different option. */
  onChange(value: T): void;
}

const CONTROL_HEIGHT_PX = 27.2;

/** Builds the quiet leading subject chip that frames the segments when a prefix is supplied. */
function renderPrefixLabel(doc: Document, className: string, text: string): HTMLSpanElement {
  const prefix = doc.createElement("span");
  prefix.className = `${className}__prefix`;
  prefix.textContent = text;
  prefix.style.cssText = [
    "display:inline-flex",
    "align-items:center",
    "height:100%",
    "padding:0 7px 0 6px",
    "margin-right:1px",
    "border-right:1px solid var(--control-border)",
    "font-size:11px",
    "font-weight:600",
    "line-height:1",
    "user-select:none",
    "color:var(--text-secondary-color)",
  ].join(";");
  return prefix;
}

/** Builds one segment radio button inside the recessed track. */
function renderSegmentButton<T extends string>(
  doc: Document,
  className: string,
  option: SegmentedOption<T>,
): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = `${className}__option`;
  button.textContent = option.label;
  button.title = option.title;
  button.dataset.value = option.value;
  button.setAttribute("role", "radio");
  button.setAttribute("aria-label", option.title);
  button.style.cssText = [
    "box-sizing:border-box",
    "height:100%",
    "display:inline-flex",
    "align-items:center",
    "justify-content:center",
    "border:none",
    // Concentric with the outer 6px frame minus its 2px track padding.
    "border-radius:4px",
    "padding:0 7px",
    "font:inherit",
    "font-size:11.5px",
    "line-height:1",
    "white-space:nowrap",
    "cursor:pointer",
    "transition:background 120ms ease,color 120ms ease",
  ].join(";");
  return button;
}

/** Paints one segment according to selection, emphasis, and hover state. */
function paintSegment(
  button: HTMLButtonElement,
  selected: boolean,
  emphasized: boolean,
  hovered: boolean,
): void {
  button.setAttribute("aria-checked", String(selected));
  button.tabIndex = selected ? 0 : -1;
  if (selected && emphasized) {
    button.style.background = "var(--communication-background)";
    button.style.color = "var(--text-on-communication-background)";
    button.style.fontWeight = "600";
    button.style.boxShadow = "none";
    return;
  }
  if (selected) {
    button.style.background = "var(--callout-background-color)";
    button.style.color = "var(--text-primary-color)";
    button.style.fontWeight = "600";
    button.style.boxShadow = "0 1px 2px var(--shadow-subtle)";
    return;
  }
  button.style.background = hovered ? "var(--control-background-subtle)" : "transparent";
  button.style.color = hovered ? "var(--text-primary-color)" : "var(--text-secondary-color)";
  button.style.fontWeight = "500";
  button.style.boxShadow = "none";
}

/** Maps WAI-ARIA radiogroup arrow/home/end keys to the next option index, or null for other keys. */
function nextIndexForKey(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

function createSegmentedRoot<T extends string>(
  doc: Document,
  options: SegmentedControlOptions<T>,
): HTMLDivElement {
  const root = doc.createElement("div");
  root.className = options.className;
  root.setAttribute("role", "radiogroup");
  root.setAttribute("aria-label", options.ariaLabel);
  root.style.cssText = [
    "box-sizing:border-box",
    `height:${CONTROL_HEIGHT_PX}px`,
    "display:inline-flex",
    "flex:0 0 auto",
    "align-items:center",
    "gap:2px",
    "padding:2px",
    "border:1px solid var(--control-border-strong)",
    "border-radius:6px",
    "background:var(--palette-neutral-4)",
    "white-space:nowrap",
  ].join(";");
  return root;
}

/**
 * Renders a compact, theme-aware header segmented control sized to the header's 27.2px control
 * height. Default/neutral selections rest as a quiet elevated pill; emphasized selections light up
 * in the theme's communication color so an active filter stands out beside adjacent header filters.
 */
export function renderSegmentedControl<T extends string>(
  doc: Document,
  options: SegmentedControlOptions<T>,
): HTMLDivElement {
  const root = createSegmentedRoot(doc, options);

  const prefixEl = options.prefix
    ? renderPrefixLabel(doc, options.className, options.prefix)
    : null;
  if (prefixEl) root.append(prefixEl);

  let selected = options.value;
  let hovered: T | null = null;
  const entries = options.options.map((option) => ({
    option,
    button: renderSegmentButton(doc, options.className, option),
  }));

  const paint = (): void => {
    const activeEmphasized = entries.some(
      ({ option }) => option.value === selected && Boolean(option.emphasized),
    );
    root.style.borderColor = activeEmphasized
      ? "var(--communication-background)"
      : "var(--control-border-strong)";
    if (prefixEl) {
      prefixEl.style.color = activeEmphasized
        ? "var(--text-primary-color)"
        : "var(--text-secondary-color)";
    }
    for (const { option, button } of entries) {
      paintSegment(
        button,
        option.value === selected,
        Boolean(option.emphasized),
        hovered === option.value,
      );
    }
  };

  const select = (next: T): void => {
    if (next === selected) return;
    selected = next;
    paint();
    options.onChange(next);
  };

  entries.forEach(({ option, button }, index) => {
    button.addEventListener("click", () => select(option.value));
    button.addEventListener("mouseenter", () => {
      hovered = option.value;
      paint();
    });
    button.addEventListener("mouseleave", () => {
      if (hovered !== option.value) return;
      hovered = null;
      paint();
    });
    button.addEventListener("keydown", (event) => {
      const targetIndex = nextIndexForKey(event.key, index, entries.length);
      if (targetIndex === null) return;
      event.preventDefault();
      const target = entries[targetIndex]!;
      target.button.focus();
      select(target.option.value);
    });
    root.append(button);
  });

  paint();
  return root;
}
