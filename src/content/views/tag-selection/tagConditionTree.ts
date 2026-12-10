import type { TrackedWorkItem } from "../../../common/ado/TrackedWorkItem";

import {
  carriesExcludedTag,
  carriesRequiredTags,
  isEmptyTagCondition,
  tagKeys,
  type TagCondition,
  type TagKeysOf,
} from "./tagCondition";

/** Add an item and everything beneath it that survived the exclusions to `into`. */
function addSurvivingSubtreeIds(
  item: TrackedWorkItem,
  surviving: ReadonlySet<number>,
  into: Set<number>,
): void {
  if (!surviving.has(item.id)) return;
  into.add(item.id);
  for (const child of item.children) {
    addSurvivingSubtreeIds(child, surviving, into);
  }
}

/**
 * The items an excluded tag leaves standing.
 *
 * Only the WEARER is ruled out — "not tagged X" means every item not tagged X — and it takes its
 * subtree with it, because a tree row cannot be drawn without the parent it hangs from. Its
 * untagged ancestors and siblings stay: ruling out whole branches that merely contain the tag
 * somewhere below left a reader asking for "everything not External" with a single survivor.
 */
function idsSurvivingExclusions(
  roots: readonly TrackedWorkItem[],
  condition: TagCondition,
  keysOf: TagKeysOf,
): Set<number> {
  const surviving = new Set<number>();
  const visit = (item: TrackedWorkItem): void => {
    if (carriesExcludedTag(item, condition, keysOf)) return;
    surviving.add(item.id);
    for (const child of item.children) visit(child);
  };
  for (const root of roots) visit(root);
  return surviving;
}

/**
 * The ids the tag condition keeps in a tree, or `null` when it narrows nothing and every item is
 * kept.
 *
 * Two stages, because "must not have" and "must have" are different questions about the tree.
 * Exclusions PRUNE every item wearing an excluded tag, with its subtree (see
 * `idsSurvivingExclusions`). Requirements NARROW what is left to the branches that satisfy them,
 * keeping the ancestors that lead to a match — a branch whose only matching work is three levels
 * down still has to be reachable, or the board would answer "nothing uses this tag" when several
 * items do — and the surviving subtree beneath it, because the match is a statement about that
 * branch and hiding the untagged detail under it would leave a matching item looking childless.
 *
 * `keysOf` lets a view count more than an item's Azure DevOps tags (see `TagKeysOf`).
 */
export function idsKeptByTagCondition(
  roots: readonly TrackedWorkItem[],
  condition: TagCondition,
  keysOf: TagKeysOf = tagKeys,
): ReadonlySet<number> | null {
  if (isEmptyTagCondition(condition)) return null;
  const surviving = idsSurvivingExclusions(roots, condition, keysOf);
  if (condition.required.size === 0) return surviving;

  const kept = new Set<number>();
  const visit = (item: TrackedWorkItem, ancestorIds: readonly number[]): void => {
    if (!surviving.has(item.id)) return;
    if (carriesRequiredTags(item, condition, keysOf)) {
      for (const id of ancestorIds) kept.add(id);
      addSurvivingSubtreeIds(item, surviving, kept);
    }
    const chain = [...ancestorIds, item.id];
    for (const child of item.children) {
      visit(child, chain);
    }
  };
  for (const root of roots) {
    visit(root, []);
  }
  return kept;
}
