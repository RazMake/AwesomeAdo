import { renderCheckboxFilter } from "../../../common/view-common/control/CheckboxFilter/CheckboxFilter";
import type {
  CheckboxFilterOption,
  CheckboxFilterSelection,
} from "../../../common/view-common/control/CheckboxFilter/CheckboxFilter";

import type { TagCondition } from "./tagCondition";

/**
 * A tag a view derives itself rather than reading from Azure DevOps, offered alongside the real ones
 * but set apart so the reader can tell where it came from.
 */
export interface SpecialTagOption {
  /** The filter value, in display spelling; lower-cased, it is the key items answer with. */
  value: string;
  /** What the row reads as. */
  label: string;
}

/** What a header's tag filter offers and reports. */
export interface TagConditionFilterOptions {
  /** The tag vocabulary on offer, in display spelling. */
  tags: readonly string[];
  /** View-derived tags, listed before `tags` and emphasized. Their values must not collide with tags. */
  specialTags?: readonly SpecialTagOption[];
  /** The condition currently narrowing the board, keyed in lower case. */
  condition: TagCondition;
  /** Called with the new condition on every tick, so the board can narrow immediately. */
  onChange(condition: TagCondition): void;
}

const TAG_FILTER_CLASS_PREFIX = "awesomeado-tag-filter";

/** The condition a filter selection expresses, keyed in lower case like every `TagCondition`. */
export function tagConditionOf(selection: CheckboxFilterSelection): TagCondition {
  return {
    required: new Set(selection.included.map((tag) => tag.toLowerCase())),
    excluded: new Set(selection.excluded.map((tag) => tag.toLowerCase())),
    matchAll: selection.matchAll,
  };
}

/**
 * The tag multi-select, given a quick-search because a team's tag vocabulary is unbounded, and the
 * combining controls because "these two but not that one" is the question a board is actually asked
 * — a plain OR cannot narrow a board where every item wears several tags.
 *
 * Every tick reports immediately: the reader builds the condition by watching what it leaves behind.
 * Boards therefore repaint their LIST rather than the header, which would close this open dropdown.
 *
 * Once a condition is active, the trigger clears it in one press instead of reopening the popup,
 * matching the other transient header filters.
 */
export function renderTagConditionFilter(
  doc: Document,
  options: TagConditionFilterOptions,
): HTMLElement {
  const { required, excluded, matchAll } = options.condition;
  const offered: CheckboxFilterOption[] = [
    ...(options.specialTags ?? []).map((tag) => ({ ...tag, emphasized: true })),
    ...options.tags.map((tag) => ({ value: tag })),
  ];
  const values = offered.map((option) => option.value);
  return renderCheckboxFilter(doc, {
    label: "Tags",
    classPrefix: TAG_FILTER_CLASS_PREFIX,
    options: offered,
    selected: values.filter((value) => required.has(value.toLowerCase())),
    excluded: values.filter((value) => excluded.has(value.toLowerCase())),
    matchAll,
    combining: true,
    searchPlaceholder: "Search tags",
    clearOnTriggerWhenActive: true,
    onChange: (selection) => options.onChange(tagConditionOf(selection)),
  }).element;
}
