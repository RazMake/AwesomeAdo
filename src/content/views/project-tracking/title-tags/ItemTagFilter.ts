import type { TrackedWorkItem } from "../../../../common/ado/TrackedWorkItem";
import { flattenWorkItems } from "../../../../common/ado/workItemTypes";
import type { ILogger } from "../../../../common/logging/ILogger";
import { renderTagConditionFilter } from "../../tag-selection/TagConditionFilter";
import {
  describeTagCondition,
  retainOfferedTags,
  tagsInUse,
  type TagCondition,
} from "../../tag-selection/tagCondition";
import { idsKeptByTagCondition } from "../../tag-selection/tagConditionTree";
import { writeTagConditionUrl } from "../../tag-selection/tagConditionUrl";

import { itemTagKeys, titleTagsInUse } from "./titleTag";

/** The board state the filter reads and writes; the view's session satisfies it. */
export interface ItemTagFilterState {
  /** The header Tags condition, keyed in lower case; title tags are keyed `[text]`. */
  itemTags: TagCondition;
}

/** Everything the header's Tags filter needs. */
export interface ItemTagFilterParams {
  doc: Document;
  /** The board's root; its children are the rows the filter judges and offers tags from. */
  root: TrackedWorkItem;
  state: ItemTagFilterState;
  logger: ILogger;
  /** Re-narrow the tree after the condition changed. */
  onChange(): void;
}

/** The mounted filter plus a way to rebuild it in place once the tree's tags may have moved. */
export interface ItemTagFilterHandle {
  element: HTMLElement;
  refresh(): void;
}

/**
 * The ids the condition keeps among the board's rows, or `null` when it narrows nothing.
 *
 * Judged over the root's children because the root is the header, not a row: a condition the root
 * alone satisfies would otherwise keep every row through their shared ancestor.
 */
export function idsKeptByItemTags(
  root: TrackedWorkItem,
  condition: TagCondition,
): ReadonlySet<number> | null {
  return idsKeptByTagCondition(root.children, condition, itemTagKeys);
}

/** `visible` narrowed by the condition; the root always stays, as the tree is rendered from it. */
export function narrowToItemTags(
  visible: ReadonlySet<number>,
  root: TrackedWorkItem,
  condition: TagCondition,
): ReadonlySet<number> {
  const kept = idsKeptByItemTags(root, condition);
  if (kept === null) return visible;
  return new Set([...visible].filter((id) => id === root.id || kept.has(id)));
}

/** How many rows a condition leaves, for a log line that explains a narrowed board. */
function keptSummary(root: TrackedWorkItem, condition: TagCondition): string {
  const total = flattenWorkItems(root.children).length;
  const kept = idsKeptByItemTags(root, condition);
  return `keeping ${kept?.size ?? total} of ${total} items`;
}

/**
 * Offer the tags in use, dropping any selected tag no item wears any more: the filter only offers
 * what exists, so a stale tag would narrow the board with no visible way to unpick it.
 */
function renderFilter(params: ItemTagFilterParams): HTMLElement {
  const { doc, root, state, logger } = params;
  const items = flattenWorkItems(root.children);
  const tags = tagsInUse(items);
  const specialTags = titleTagsInUse(items);
  state.itemTags = retainOfferedTags(
    state.itemTags,
    [...tags, ...specialTags.map((tag) => tag.value)],
    logger,
    "Project Tracking",
  );
  writeTagConditionUrl(doc, state.itemTags);
  return renderTagConditionFilter(doc, {
    tags,
    specialTags,
    condition: state.itemTags,
    onChange: (condition) => {
      state.itemTags = condition;
      writeTagConditionUrl(doc, condition);
      logger.info(
        `Project Tracking tag filter set to ${describeTagCondition(condition)}: ` +
          `${keptSummary(root, condition)}.`,
      );
      params.onChange();
    },
  });
}

/**
 * The header's **Tags** filter: the shared catalog-style tag condition over the board's rows, with
 * each row's title tag (see `parseTitleTag`) offered as an emphasized tag of its own.
 *
 * A tick repaints only the tree, so an open dropdown survives it. `refresh` rebuilds the control for
 * the case that changes what it offers — an edit that renamed or re-tagged an item.
 */
export function renderItemTagFilter(params: ItemTagFilterParams): ItemTagFilterHandle {
  let current = renderFilter(params);
  return {
    get element() {
      return current;
    },
    refresh: () => {
      const next = renderFilter(params);
      // Keep whatever layout the mounting header applied to the old control.
      next.style.cssText = current.style.cssText;
      current.replaceWith(next);
      current = next;
    },
  };
}
