# `SegmentedControl`

A compact, theme-aware header segmented control for choosing one mode from a small fixed set of
mutually exclusive options. Sized to the shared `27.2px` header control height so it aligns cleanly
with `HeaderButtons`, `CheckboxFilter`, and `SprintPicker`.

## Usage

```ts
import { renderSegmentedControl } from "../../../../common/view-common/control/SegmentedControl/SegmentedControl";

type DoneMode = "recent" | "only" | "hide";

const filter = renderSegmentedControl<DoneMode>(doc, {
  className: "awesomeado-resolved-filter",
  ariaLabel: "Done items filter",
  prefix: "Done items",
  value: "recent",
  options: [
    { value: "recent", label: "Recent", title: "Show active and recent Done items" },
    { value: "only", label: "Only", title: "Show only Done items", emphasized: true },
    { value: "hide", label: "Hide", title: "Hide all Done items", emphasized: true },
  ],
  onChange: (mode) => applyMode(mode),
});
```

## Public API

- `renderSegmentedControl<T>(doc, options): HTMLDivElement` — builds a `role="radiogroup"` track
  with an optional quiet leading `prefix` label and one `role="radio"` button per option.
- `SegmentedOption<T>` — `{ value, label, title, emphasized? }`. Unemphasized selections render as a
  quiet elevated pill so the default state stays calm; `emphasized: true` selections fill with
  `--communication-background` and tint the outer border so an active filter cannot be mistaken for
  the default view.
- Keyboard support follows the WAI-ARIA radiogroup pattern: roving `tabIndex`, `ArrowLeft` /
  `ArrowRight` / `ArrowUp` / `ArrowDown` (wrapping), `Home`, and `End`.
