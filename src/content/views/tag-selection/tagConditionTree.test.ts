import { describe, expect, it } from "vitest";

import type { TrackedWorkItem } from "../../../common/ado/TrackedWorkItem";

import { isEmptyTagCondition, tagKeys, type TagCondition } from "./tagCondition";
import { idsKeptByTagCondition } from "./tagConditionTree";

/** A minimal tracked item: only ids, tags, title, and children are read by the tree walk. */
function item(id: number, tags: string[], children: TrackedWorkItem[] = []): TrackedWorkItem {
  return { id, title: `Item ${id}`, tags, children } as unknown as TrackedWorkItem;
}

const tree = [
  item(1, [], [item(2, ["api"], [item(3, [])]), item(4, ["api", "legacy"])]),
  item(5, [], [item(6, ["docs"])]),
];

function condition(required: string[], excluded: string[] = [], matchAll = false): TagCondition {
  return { required: new Set(required), excluded: new Set(excluded), matchAll };
}

function ids(kept: ReadonlySet<number> | null): number[] {
  return kept === null ? [] : [...kept].sort((a, b) => a - b);
}

describe("idsKeptByTagCondition requirements", () => {
  it("keeps everything when the condition narrows nothing", () => {
    expect(idsKeptByTagCondition(tree, condition([]))).toBeNull();
    expect(isEmptyTagCondition(condition([]))).toBe(true);
  });

  it("keeps a match, the ancestors that lead to it, and everything beneath it", () => {
    expect(ids(idsKeptByTagCondition(tree, condition(["docs"])))).toEqual([5, 6]);
  });

  it("drops the branches with no match at all", () => {
    expect(ids(idsKeptByTagCondition(tree, condition(["api"])))).toEqual([1, 2, 3, 4]);
  });

  it("keeps nothing when no item matches", () => {
    expect(ids(idsKeptByTagCondition(tree, condition(["missing"])))).toEqual([]);
  });

  it("requires any one tag by default and every tag once the caller asks for all", () => {
    expect(ids(idsKeptByTagCondition(tree, condition(["api", "docs"])))).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(ids(idsKeptByTagCondition(tree, condition(["api", "legacy"], [], true)))).toEqual([
      1, 4,
    ]);
  });
});

describe("idsKeptByTagCondition exclusions", () => {
  it("hides only the items wearing an excluded tag, keeping their untagged ancestors", () => {
    // Only item 6 wears "docs": its parent 5 is not tagged, so it stays with every other branch.
    expect(ids(idsKeptByTagCondition(tree, condition([], ["docs"])))).toEqual([1, 2, 3, 4, 5]);
  });

  it("takes a wearer's subtree with it, as a row cannot hang from a hidden parent", () => {
    expect(ids(idsKeptByTagCondition(tree, condition([], ["api"])))).toEqual([1, 5, 6]);
  });

  it("answers a requirement only from the items the exclusions left standing", () => {
    // Item 4 wears both, so it goes; item 2 still matches "api" and keeps its parent and child.
    expect(ids(idsKeptByTagCondition(tree, condition(["api"], ["legacy"])))).toEqual([1, 2, 3]);
  });

  it("never brings an excluded descendant back through a matching ancestor's subtree", () => {
    expect(ids(idsKeptByTagCondition(tree, condition([], ["legacy"])))).toEqual([1, 2, 3, 5, 6]);
    const nested = [item(1, ["api"], [item(2, ["legacy"]), item(3, [])])];
    expect(ids(idsKeptByTagCondition(nested, condition(["api"], ["legacy"])))).toEqual([1, 3]);
  });
});

describe("idsKeptByTagCondition keysOf", () => {
  it("judges items by the keys the caller derives, not only their Azure DevOps tags", () => {
    const keysOf = (tracked: TrackedWorkItem): string[] =>
      tracked.id === 3 ? [...tagKeys(tracked), "[derived]"] : tagKeys(tracked);

    expect(ids(idsKeptByTagCondition(tree, condition(["[derived]"]), keysOf))).toEqual([1, 2, 3]);
    expect(ids(idsKeptByTagCondition(tree, condition([], ["[derived]"]), keysOf))).toEqual([
      1, 2, 4, 5, 6,
    ]);
  });
});
