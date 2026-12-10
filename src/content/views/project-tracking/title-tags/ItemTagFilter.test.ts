import { afterEach, describe, expect, it, vi } from "vitest";

import type { TrackedWorkItem } from "../../../../common/ado/TrackedWorkItem";
import { emptyTagCondition, type TagCondition } from "../../tag-selection/tagCondition";

import { narrowToItemTags, renderItemTagFilter, type ItemTagFilterState } from "./ItemTagFilter";

const PREFIX = "awesomeado-tag-filter";

function item(
  id: number,
  title: string,
  tags: string[],
  children: TrackedWorkItem[] = [],
): TrackedWorkItem {
  return { id, title, tags, children } as unknown as TrackedWorkItem;
}

function tree(): TrackedWorkItem {
  return item(
    1,
    "(Root) Project",
    ["rootonly"],
    [
      item(2, "(Beta) Checkout", ["API"], [item(3, "Task", [])]),
      item(4, "[Alpha] Search", []),
      item(5, "Docs", ["docs"]),
    ],
  );
}

function condition(required: string[], excluded: string[] = []): TagCondition {
  return { required: new Set(required), excluded: new Set(excluded), matchAll: false };
}

function mount(root: TrackedWorkItem, itemTags: TagCondition = emptyTagCondition()) {
  const state: ItemTagFilterState = { itemTags };
  const logger = { info: vi.fn<(message: string) => void>(), error: vi.fn() };
  const onChange = vi.fn();
  window.history.replaceState(null, "", "/org/project/_queries/query/abc");
  const handle = renderItemTagFilter({ doc: document, root, state, logger, onChange });
  document.body.append(handle.element);
  return { handle, state, logger, onChange };
}

const rows = (element: HTMLElement): HTMLElement[] => [
  ...element.querySelectorAll<HTMLElement>(`.${PREFIX}__option`),
];

const offeredValues = (element: HTMLElement): string[] =>
  rows(element).map((row) => row.querySelector<HTMLInputElement>("input")!.value);

function openFilter(element: HTMLElement): void {
  element.querySelector<HTMLButtonElement>(`.${PREFIX}__trigger`)!.click();
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("narrowToItemTags", () => {
  it("keeps every row when the condition narrows nothing", () => {
    const visible = new Set([1, 2, 3, 4, 5]);

    expect(narrowToItemTags(visible, tree(), emptyTagCondition())).toBe(visible);
  });

  it("narrows by a title tag like any other tag, keeping the root and the match's subtree", () => {
    const visible = new Set([1, 2, 3, 4, 5]);

    expect([...narrowToItemTags(visible, tree(), condition(["[beta]"]))]).toEqual([1, 2, 3]);
    expect([...narrowToItemTags(visible, tree(), condition([], ["[alpha]"]))]).toEqual([
      1, 2, 3, 5,
    ]);
  });

  it("ignores the root's own tags, since the root is the header rather than a row", () => {
    const visible = new Set([1, 2, 3, 4, 5]);

    expect([...narrowToItemTags(visible, tree(), condition(["rootonly"]))]).toEqual([1]);
  });

  it("keeps a row whose child alone wears an excluded tag, hiding only that child", () => {
    const root = item(1, "Project", [], [item(2, "Checkout", [], [item(3, "Task", ["external"])])]);
    const visible = new Set([1, 2, 3]);

    expect([...narrowToItemTags(visible, root, condition([], ["external"]))]).toEqual([1, 2]);
  });
});

describe("renderItemTagFilter - offering", () => {
  it("lists the rows' title tags first and emphasized, then their Azure DevOps tags", () => {
    const { handle } = mount(tree());
    openFilter(handle.element);

    const offered = rows(handle.element);
    expect(offeredValues(handle.element)).toEqual(["[Alpha]", "[Beta]", "API", "docs"]);
    expect(offered[0]!.textContent).toContain("Alpha");
    expect(offered[0]!.textContent).not.toContain("[");
    expect(offered[0]!.querySelector(".awesomeado-checkbox-filter__emphasized")).not.toBeNull();
    expect(offered[2]!.querySelector(".awesomeado-checkbox-filter__emphasized")).toBeNull();
  });

  it("drops a seeded tag no row carries, logs it, and keeps the URL in step", () => {
    const { state, logger } = mount(tree(), condition(["[beta]", "[gone]"]));

    expect([...state.itemTags.required]).toEqual(["[beta]"]);
    expect(logger.info).toHaveBeenCalledWith(
      "Project Tracking dropped tag filter(s) no item wears any more: [gone].",
    );
    expect(new URLSearchParams(window.location.search).get("tags")).toBe("[beta]");
  });
});

describe("renderItemTagFilter - changes", () => {
  it("records a tick, writes it to the URL, logs the outcome, and re-narrows the board", () => {
    const { handle, state, logger, onChange } = mount(tree());
    openFilter(handle.element);

    rows(handle.element)[1]!.querySelector<HTMLInputElement>("input")!.click();

    expect([...state.itemTags.required]).toEqual(["[beta]"]);
    expect(new URLSearchParams(window.location.search).get("tags")).toBe("[beta]");
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringMatching(/^Project Tracking tag filter set to .*: keeping 2 of 4 items\.$/),
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("rebuilds in place from the live tree, keeping the layout the header applied", () => {
    const root = tree();
    const { handle } = mount(root);
    const before = handle.element;
    before.style.flex = "0 0 auto";
    root.children[2]!.title = "[Gamma] Docs";

    handle.refresh();

    expect(handle.element).not.toBe(before);
    expect(before.isConnected).toBe(false);
    expect(handle.element.isConnected).toBe(true);
    expect(handle.element.style.flex).toBe("0 0 auto");
    openFilter(handle.element);
    expect(offeredValues(handle.element)).toContain("[Gamma]");
  });
});
