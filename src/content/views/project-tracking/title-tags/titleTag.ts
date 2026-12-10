import type { TrackedWorkItem } from "../../../../common/ado/TrackedWorkItem";
import type { SpecialTagOption } from "../../tag-selection/TagConditionFilter";
import { tagKeys } from "../../tag-selection/tagCondition";

/** A title split into what the row shows and the tag its prefix names. */
export interface TitleTag {
  /** The title to display: without the prefix, unless the prefix is all there is. */
  displayTitle: string;
  /** The prefix's text, trimmed, or null when the title has no tag prefix. */
  tag: string | null;
}

// Matching brackets only: "(text]" is ordinary title text, not a half-typed tag. The inner text may
// not contain its own bracket kind, so "(a) (b) Title" tags "a" and leaves "(b) Title" as the title.
const TITLE_TAG_PREFIX = /^\s*(?:\(([^()]*)\)|\[([^[\]]*)\])\s*([\s\S]*)$/;

/**
 * Split a title that starts with `(text)` or `[text]` into that text and the rest.
 *
 * A title made of nothing but the prefix keeps it, so the row is never left without a title; it
 * still counts as tagged. An empty prefix (`()`, `[ ]`) is ordinary title text — there is no tag to
 * name.
 */
export function parseTitleTag(title: string): TitleTag {
  const match = TITLE_TAG_PREFIX.exec(title);
  const tag = (match?.[1] ?? match?.[2] ?? "").trim();
  if (match === null || tag.length === 0) return { displayTitle: title, tag: null };
  const rest = (match[3] ?? "").trim();
  return { displayTitle: rest.length > 0 ? rest : title, tag };
}

/**
 * The filter value for a title tag: its text in square brackets.
 *
 * Bracketed so it can never collide with an Azure DevOps tag of the same text — the reader picked a
 * title prefix, not the tag — and so `(text)` and `[text]` titles share one value.
 */
export function titleTagValue(tag: string): string {
  return `[${tag}]`;
}

/** Every key an item answers a tag condition with: its Azure DevOps tags plus its title tag. */
export function itemTagKeys(item: TrackedWorkItem): string[] {
  const { tag } = parseTitleTag(item.title);
  const keys = tagKeys(item);
  return tag === null ? keys : [...keys, titleTagValue(tag).toLowerCase()];
}

/** The distinct title tags worn by `items` (first spelling wins), ordered case-insensitively. */
export function titleTagsInUse(items: readonly TrackedWorkItem[]): SpecialTagOption[] {
  const byKey = new Map<string, SpecialTagOption>();
  for (const item of items) {
    const { tag } = parseTitleTag(item.title);
    if (tag === null) continue;
    const value = titleTagValue(tag);
    const key = value.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, { value, label: tag });
  }
  return [...byKey.values()].sort((left, right) =>
    left.label.localeCompare(right.label, undefined, { sensitivity: "base" }),
  );
}
