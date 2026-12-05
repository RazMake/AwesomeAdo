import { describe, expect, it, vi } from "vitest";

import { renderSegmentedControl, type SegmentedOption } from "./SegmentedControl";

type Mode = "normal" | "only" | "hide";

const THREE_MODES: readonly SegmentedOption<Mode>[] = [
  { value: "normal", label: "Normal", title: "Normal view — active and recent Done" },
  { value: "only", label: "Only", title: "Show only Done items", emphasized: true },
  { value: "hide", label: "Hide", title: "Hide all Done items", emphasized: true },
];

function optionButton(root: HTMLElement, value: Mode): HTMLButtonElement {
  return root.querySelector<HTMLButtonElement>(`button[data-value="${value}"]`)!;
}

describe("renderSegmentedControl — rendering & emphasis", () => {
  it("renders a radiogroup with an optional prefix and quiet elevated default pill", () => {
    const control = renderSegmentedControl(document, {
      className: "awesomeado-resolved-filter",
      ariaLabel: "Done items filter",
      prefix: "Done",
      options: THREE_MODES,
      value: "normal",
      onChange: vi.fn(),
    });

    expect(control.className).toBe("awesomeado-resolved-filter");
    expect(control.getAttribute("role")).toBe("radiogroup");
    expect(control.getAttribute("aria-label")).toBe("Done items filter");
    expect(control.style.height).toBe("27.2px");
    expect(control.style.borderColor).toBe("var(--control-border-strong)");

    const prefix = control.querySelector<HTMLElement>(".awesomeado-resolved-filter__prefix");
    expect(prefix?.textContent).toBe("Done");
    expect(prefix?.style.color).toBe("var(--text-secondary-color)");

    const normal = optionButton(control, "normal");
    const only = optionButton(control, "only");
    expect(normal.getAttribute("role")).toBe("radio");
    expect(normal.getAttribute("aria-checked")).toBe("true");
    expect(normal.tabIndex).toBe(0);
    expect(normal.style.background).toBe("var(--callout-background-color)");
    expect(normal.style.color).toBe("var(--text-primary-color)");
    expect(only.getAttribute("aria-checked")).toBe("false");
    expect(only.tabIndex).toBe(-1);
    expect(only.style.background).toBe("transparent");
  });

  it("omits the prefix element when none is configured", () => {
    const control = renderSegmentedControl(document, {
      className: "test-segmented",
      ariaLabel: "Mode",
      options: THREE_MODES,
      value: "normal",
      onChange: vi.fn(),
    });

    expect(control.querySelector(".test-segmented__prefix")).toBeNull();
  });

  it("lights up an emphasized selection and tints the outer frame border", () => {
    const control = renderSegmentedControl(document, {
      className: "awesomeado-resolved-filter",
      ariaLabel: "Done items filter",
      prefix: "Done",
      options: THREE_MODES,
      value: "only",
      onChange: vi.fn(),
    });

    const only = optionButton(control, "only");
    const prefix = control.querySelector<HTMLElement>(".awesomeado-resolved-filter__prefix");
    expect(control.style.borderColor).toBe("var(--communication-background)");
    expect(prefix?.style.color).toBe("var(--text-primary-color)");
    expect(only.getAttribute("aria-checked")).toBe("true");
    expect(only.style.background).toBe("var(--communication-background)");
    expect(only.style.color).toBe("var(--text-on-communication-background)");
  });
});

describe("renderSegmentedControl — pointer interaction", () => {
  it("switches modes on click, ignores re-clicking the active mode, and updates styles", () => {
    const onChange = vi.fn();
    const control = renderSegmentedControl(document, {
      className: "awesomeado-resolved-filter",
      ariaLabel: "Done items filter",
      prefix: "Done",
      options: THREE_MODES,
      value: "normal",
      onChange,
    });

    optionButton(control, "normal").click();
    expect(onChange).not.toHaveBeenCalled();

    optionButton(control, "hide").click();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("hide");
    expect(optionButton(control, "hide").getAttribute("aria-checked")).toBe("true");
    expect(optionButton(control, "hide").style.background).toBe("var(--communication-background)");
    expect(optionButton(control, "normal").getAttribute("aria-checked")).toBe("false");
    expect(control.style.borderColor).toBe("var(--communication-background)");

    optionButton(control, "normal").click();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith("normal");
    expect(control.style.borderColor).toBe("var(--control-border-strong)");
  });

  it("tints an unselected option on hover without altering the active option", () => {
    const control = renderSegmentedControl(document, {
      className: "awesomeado-resolved-filter",
      ariaLabel: "Done items filter",
      options: THREE_MODES,
      value: "normal",
      onChange: vi.fn(),
    });

    const only = optionButton(control, "only");
    only.dispatchEvent(new MouseEvent("mouseenter"));
    expect(only.style.background).toBe("var(--control-background-subtle)");
    expect(only.style.color).toBe("var(--text-primary-color)");

    only.dispatchEvent(new MouseEvent("mouseleave"));
    expect(only.style.background).toBe("transparent");
    expect(only.style.color).toBe("var(--text-secondary-color)");
  });
});

describe("renderSegmentedControl — keyboard navigation", () => {
  it("moves selection across segments with Arrow, Home, and End keys", () => {
    const onChange = vi.fn();
    const control = renderSegmentedControl(document, {
      className: "awesomeado-resolved-filter",
      ariaLabel: "Done items filter",
      options: THREE_MODES,
      value: "normal",
      onChange,
    });
    document.body.append(control);

    try {
      optionButton(control, "normal").dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
      expect(onChange).toHaveBeenLastCalledWith("only");
      expect(document.activeElement).toBe(optionButton(control, "only"));

      optionButton(control, "only").dispatchEvent(
        new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
      );
      expect(onChange).toHaveBeenLastCalledWith("hide");

      optionButton(control, "hide").dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
      expect(onChange).toHaveBeenLastCalledWith("normal");

      optionButton(control, "normal").dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
      );
      expect(onChange).toHaveBeenLastCalledWith("hide");

      optionButton(control, "hide").dispatchEvent(
        new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }),
      );
      expect(onChange).toHaveBeenLastCalledWith("normal");

      // Unhandled keys do not fire onChange.
      const before = onChange.mock.calls.length;
      optionButton(control, "normal").dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      expect(onChange).toHaveBeenCalledTimes(before);
    } finally {
      control.remove();
    }
  });
});
