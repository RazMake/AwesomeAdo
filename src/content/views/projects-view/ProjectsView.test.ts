import { afterEach, describe, expect, it, vi } from "vitest";

import type { TrackedWorkItem, TypeCatalogEntry } from "../../../common/ado/TrackedWorkItem";
import type { CatalogFavoritesStatus } from "../../../common/browser/Favorites";
import type {
  EnhancedViewContext,
  EnhancedViewServices,
} from "../../../common/view-common/EnhancedView";
import { readUrlTagCondition } from "../tag-selection/tagConditionUrl";

import { projectsView } from "./ProjectsView";

const TYPES: TypeCatalogEntry[] = [
  {
    name: "Epic",
    color: "ff6b6b",
    icon: "epic.svg",
    // What the content composition root stamps on the first configured type.
    rootKind: "project",
    etaField: null,
    children: ["Story"],
    columns: [
      { column: "Active", states: ["Active", "New"] },
      { column: "Done", states: ["Closed"] },
    ],
  },
  {
    name: "Story",
    color: "4fc3f7",
    icon: "story.svg",
    etaField: null,
    children: [],
    columns: [
      { column: "Active", states: ["Active"] },
      { column: "Done", states: ["Closed"] },
    ],
  },
];

/** A tracked item carrying only what the board paints; each test overrides what it is about. */
function item(overrides: Partial<TrackedWorkItem> & { id: number }): TrackedWorkItem {
  return {
    rev: 1,
    type: "Epic",
    title: `Item ${overrides.id}`,
    state: "Active",
    priority: null,
    assignedTo: null,
    areaPath: null,
    iterationPath: null,
    sprintName: null,
    createdDate: "2026-07-01T00:00:00Z",
    createdBy: null,
    changedDate: "2026-07-01T00:00:00Z",
    changedBy: null,
    stateChangeDate: "2026-07-01T00:00:00Z",
    description: "",
    noteCount: 0,
    tags: [],
    importance: overrides.id,
    eta: null,
    children: [],
    ...overrides,
  };
}

/**
 * The fixture query: two projects that both carry the query's own `Catalog` tag, the first with a
 * tagged story and a grandchild. Module-scope because it never varies; a test that needs another
 * shape passes its own roots.
 */
const FIXTURE_ROOTS: TrackedWorkItem[] = [
  item({
    id: 1,
    title: "Payments",
    tags: ["Catalog", "Platform"],
    children: [
      item({
        id: 2,
        type: "Story",
        title: "Card capture",
        tags: ["Api"],
        assignedTo: { displayName: "Alice", uniqueName: null, imageUrl: null },
        children: [item({ id: 3, type: "Story", title: "Retry on decline" })],
      }),
    ],
  }),
  item({
    id: 4,
    title: "Reporting",
    state: "Closed",
    tags: ["Catalog"],
    children: [item({ id: 5, type: "Story", title: "Weekly export", tags: ["Docs"] })],
  }),
];

/**
 * A fresh copy of the fixture for one board.
 *
 * The catalog now EDITS the items it loaded — a tag write, a completion, a re-rank all fold their
 * result back onto the tree in place — so handing every test the same objects would let one test's
 * successful write decide what the next one starts from.
 */
function fixtureRoots(): TrackedWorkItem[] {
  return structuredClone(FIXTURE_ROOTS);
}

/** Only the services this view actually reaches for; anything else would be unreachable state. */
function createServices(overrides?: Partial<EnhancedViewServices>): EnhancedViewServices {
  return {
    loadTree: async () => ({ isTreeQuery: true, roots: fixtureRoots(), error: null }),
    getTypes: () => TYPES,
    logger: { info: () => undefined, error: () => undefined },
    openDiagnosticsLog: () => undefined,
    userDirectory: { search: async () => [], resolve: async () => null },
    now: () => new Date("2026-07-15T00:00:00Z"),
    // Nothing in the fixtures owns a tracking query, so the default answers "none linked"; the tests
    // that exercise the lifecycle commands override these with recorders.
    projectQueries: {
      readLinks: async () => ({ links: [], error: null }),
      create: async () => ({ ok: true, queryId: "query-2", rev: 2 }),
      remove: async () => ({ ok: true, rev: 3 }),
    },
    createWorkItem: { create: async () => ({ ok: true, id: 900, rev: 1 }) },
    queryBindings: { bind: async () => undefined, unbind: async () => undefined },
    // No sprints by default: only the tests that exercise the add-a-project row care, and an empty
    // window is what leaves a new project on the Azure DevOps project's own iteration.
    loadSprintWindow: async () => ({ entries: [], currentName: null }),
    writeField: async () => ({ ok: true, rev: 2 }),
    reorderItem: async () => ({ ok: true }),
    currentTeam: () => "team-guid",
    ...overrides,
  } as EnhancedViewServices;
}

function createContext(overrides?: Partial<EnhancedViewContext>): EnhancedViewContext {
  return {
    doc: document,
    queryId: "query-1",
    properties: {},
    services: createServices(),
    ...overrides,
  };
}

/** Mount the board and let its single load settle, which is what puts rows on screen. */
async function renderBoard(context: EnhancedViewContext = createContext()): Promise<HTMLElement> {
  const root = projectsView.render(context);
  document.body.append(root);
  await vi.waitFor(() => expect(root.querySelector(".awesomeado-projects__header")).not.toBeNull());
  return root;
}

const titles = (root: HTMLElement): (string | null)[] =>
  [...root.querySelectorAll(".awesomeado-projects__title")].map((title) => title.textContent);

const clickOutline = (root: HTMLElement, action: "expand" | "collapse"): void => {
  root.querySelector<HTMLButtonElement>(`.awesomeado-projects__${action}-all`)!.click();
};

const clickTwisty = (root: HTMLElement, id: number): void => {
  root
    .querySelector<HTMLButtonElement>(
      `.awesomeado-projects__item[data-item-id="${id}"] .awesomeado-projects__twisty`,
    )!
    .click();
};

/** The filter rows now carry an exclusion toggle, so the value is read off the checkbox itself. */
const tagOptions = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(".awesomeado-tag-filter__option"),
];

const tagOptionValues = (root: HTMLElement): string[] =>
  tagOptions(root).map((row) => row.querySelector("input")!.value);

const openTagFilter = (root: HTMLElement): void => {
  root.querySelector<HTMLButtonElement>(".awesomeado-tag-filter__trigger")!.click();
};

/** Dismiss an open dropdown the way a reader does: a pointer press on the board behind it. */
const dismissPopup = (): void => {
  document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
};

const tagOptionRow = (root: HTMLElement, label: string): HTMLElement =>
  tagOptions(root).find((row) => row.querySelector("input")!.value === label)!;

/** Tick one tag and leave the dropdown, which is what puts the composed condition on the board. */
const clickTagOption = (root: HTMLElement, label: string): void => {
  openTagFilter(root);
  tagOptionRow(root, label).querySelector("input")!.click();
  dismissPopup();
};

const clickTagExclude = (root: HTMLElement, label: string): void => {
  openTagFilter(root);
  tagOptionRow(root, label)
    .querySelector<HTMLButtonElement>(".awesomeado-tag-filter__exclude")!
    .click();
  dismissPopup();
};

// The board keeps the page URL naming its tag condition, so the URL is shared test state and has to
// be reset alongside the DOM.
afterEach(() => {
  document.body.replaceChildren();
  window.history.replaceState({}, "", "/");
});

describe("projectsView - shell", () => {
  it("says so rather than rendering an empty board when data services are unavailable", () => {
    const root = projectsView.render({ doc: document, queryId: "q", properties: {} });

    expect(root.querySelector(".awesomeado-view__title")?.textContent).toBe(
      "All Projects Catalog View",
    );
    expect(root.querySelector(".awesomeado-view__message")?.textContent).toBe(
      "Data services are unavailable.",
    );
  });

  it("shows the view's own title while the query is still loading", () => {
    const root = projectsView.render(createContext());

    expect(root.querySelector(".awesomeado-view__title")?.textContent).toBe(
      "All Projects Catalog View",
    );
    expect(root.querySelector(".awesomeado-view__message")?.textContent).toBe(
      "Loading projects\u2026",
    );
  });

  it("keeps a failed load off the board and records the cause", async () => {
    const error = vi.fn();
    const context = createContext({
      services: createServices({
        loadTree: async () => ({ isTreeQuery: true, roots: [], error: "boom" }),
        logger: { info: () => undefined, error },
      }),
    });
    const root = projectsView.render(context);

    await vi.waitFor(() =>
      expect(root.querySelector(".awesomeado-view__message")?.textContent).toBe(
        "Could not load this query.",
      ),
    );
    expect(error).toHaveBeenCalledWith(
      "All Projects Catalog View could not load the query",
      expect.any(Error),
    );
  });

  it("explains an empty query instead of leaving a blank surface", async () => {
    const root = await renderBoard(
      createContext({
        services: createServices({
          loadTree: async () => ({ isTreeQuery: true, roots: [], error: null }),
        }),
      }),
    );

    expect(root.querySelector(".awesomeado-empty-state__message")?.textContent).toBe(
      "This query returned no work items.",
    );
  });
});

describe("projectsView - project list", () => {
  it("lists the query's top-level items as projects, closed, with their children hidden", async () => {
    const root = await renderBoard();

    expect(titles(root)).toEqual(["Payments", "Reporting"]);
    expect(root.querySelectorAll(".awesomeado-projects__children")).toHaveLength(0);
  });

  it("shows how many children a project has, and no tags, status or nested detail", async () => {
    const root = await renderBoard();
    const payments = root.querySelector<HTMLElement>(".awesomeado-projects__item")!;

    expect(payments.querySelector(".awesomeado-projects__child-count")?.textContent).toBe("1");
    expect(payments.querySelector(".awesomeado-tag-pill")).toBeNull();
    expect(root.querySelector(".awesomeado-status__badge")).toBeNull();
    expect(root.textContent).not.toContain("Alice");
  });

  it("puts the child count immediately after the title it counts for", async () => {
    const root = await renderBoard();
    const line = root.querySelector<HTMLElement>(".awesomeado-projects__row")!;
    const title = line.querySelector(".awesomeado-projects__title")!;

    expect(title.nextElementSibling?.className).toBe("awesomeado-projects__child-count");
  });

  it("leaves a childless project without a count at all", async () => {
    const root = await renderBoard(
      createContext({
        services: createServices({
          loadTree: async () => ({
            isTreeQuery: true,
            roots: [item({ id: 1, title: "Payments" })],
            error: null,
          }),
        }),
      }),
    );

    expect(root.querySelector(".awesomeado-projects__child-count")).toBeNull();
  });

  it("orders projects by the binding's ordering policy", async () => {
    const root = await renderBoard(createContext({ properties: { orderingPolicy: "title" } }));

    expect(titles(root)).toEqual(["Payments", "Reporting"]);
  });
});

describe("projectsView - ordering picker", () => {
  const UNSORTED_ROOTS = [
    item({ id: 1, title: "Zebra", importance: 1 }),
    item({ id: 2, title: "Apple", importance: 2 }),
  ];

  async function renderUnsortedBoard(): Promise<HTMLElement> {
    return renderBoard(
      createContext({
        services: createServices({
          loadTree: async () => ({ isTreeQuery: true, roots: UNSORTED_ROOTS, error: null }),
        }),
      }),
    );
  }

  it("names the binding's ordering in the header's sort glyph", async () => {
    const root = await renderUnsortedBoard();

    expect(
      root.querySelector(".awesomeado-projects__header-corner .awesomeado-ordering"),
    ).not.toBeNull();
    expect(root.querySelector<HTMLElement>(".awesomeado-ordering__trigger")!.title).toBe(
      "Ordering: By Importance (most important first)",
    );
  });

  it("keeps Tags immediately left of Refresh at the far right of the title band", async () => {
    const root = await renderUnsortedBoard();
    const titleBand = root.querySelector(".awesomeado-projects__header-title")!;
    const actions = titleBand.querySelector<HTMLElement>(".awesomeado-projects__filters")!;
    const tags = actions.querySelector(".awesomeado-tag-filter");
    const refresh = actions.querySelector(".awesomeado-projects__refresh");

    expect(titleBand.lastElementChild).toBe(actions);
    expect([...actions.children]).toEqual(expect.arrayContaining([tags, refresh]));
    expect(actions.firstElementChild).toBe(tags);
    expect(actions.lastElementChild).toBe(refresh);
    expect(actions.style.marginLeft).toBe("auto");
  });

  it("wraps whole header controls instead of squeezing their labels", async () => {
    const root = await renderUnsortedBoard();
    const top = root.querySelector<HTMLElement>(".awesomeado-projects__header-top")!;
    const titleBand = root.querySelector<HTMLElement>(".awesomeado-projects__header-title")!;
    const filters = titleBand.querySelector<HTMLElement>(".awesomeado-projects__filters")!;
    const tags = filters.querySelector<HTMLElement>(".awesomeado-tag-filter")!;
    const refresh = filters.querySelector<HTMLElement>(".awesomeado-projects__refresh")!;

    expect(top.style.flexWrap).toBe("wrap");
    expect(titleBand.style.flexWrap).toBe("wrap");
    expect(filters.style.flexWrap).toBe("wrap");
    expect(tags.style.flex).toBe("0 0 auto");
    expect(tags.style.whiteSpace).toBe("nowrap");
    expect(refresh.style.flex).toBe("0 0 auto");
  });

  it("re-orders the board from the items already loaded when another policy is picked", async () => {
    const root = await renderUnsortedBoard();
    expect(titles(root)).toEqual(["Zebra", "Apple"]);

    root.querySelector<HTMLButtonElement>(".awesomeado-ordering__trigger")!.click();
    root
      .querySelector<HTMLButtonElement>(".awesomeado-ordering__option[data-policy='title']")!
      .click();

    expect(titles(root)).toEqual(["Apple", "Zebra"]);
  });
});

describe("projectsView - expanding", () => {
  it("reveals a project's children when its twisty is pressed, and hides them again", async () => {
    const root = await renderBoard();
    const twisty = root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!;

    twisty.click();
    expect(titles(root)).toEqual(["Payments", "Card capture", "Reporting"]);

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();
    expect(titles(root)).toEqual(["Payments", "Reporting"]);
  });

  it("opens one level per header click and closes one level at a time in reverse order", async () => {
    const root = await renderBoard();
    const collapsed = ["Payments", "Reporting"];
    const projects = ["Payments", "Card capture", "Reporting", "Weekly export"];
    const deliverables = [
      "Payments",
      "Card capture",
      "Retry on decline",
      "Reporting",
      "Weekly export",
    ];

    expect(titles(root)).toEqual(collapsed);
    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(collapsed);
    clickOutline(root, "expand");
    expect(titles(root)).toEqual(projects);
    clickOutline(root, "expand");
    expect(titles(root)).toEqual(deliverables);
    clickOutline(root, "expand");
    expect(titles(root)).toEqual(deliverables);
    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(projects);
    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(collapsed);
    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(collapsed);
  });

  it("fills the shallowest partly closed level and collapses the deepest open one", async () => {
    const root = await renderBoard();
    clickTwisty(root, 1);
    clickTwisty(root, 2);

    clickOutline(root, "expand");
    expect(titles(root)).toEqual([
      "Payments",
      "Card capture",
      "Retry on decline",
      "Reporting",
      "Weekly export",
    ]);

    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(["Payments", "Card capture", "Reporting", "Weekly export"]);
    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(["Payments", "Reporting"]);
  });

  it("gives a childless project no twisty to press", async () => {
    const root = await renderBoard();

    clickOutline(root, "expand");
    clickOutline(root, "expand");
    const leaf = [...root.querySelectorAll<HTMLElement>(".awesomeado-projects__item")].find(
      (candidate) => candidate.dataset.itemId === "3",
    )!;

    expect(leaf.querySelector(".awesomeado-projects__twisty")).toBeNull();
    expect(leaf.querySelector(".awesomeado-projects__twisty-spacer")).not.toBeNull();
  });
});

describe("projectsView - filtered outline", () => {
  it("leaves tag-filtered branches closed when stepping through the shown tree", async () => {
    const root = await renderBoard();
    clickTagOption(root, "Docs");

    clickOutline(root, "expand");
    expect(titles(root)).toEqual(["Reporting", "Weekly export"]);
    clickOutline(root, "expand");
    expect(titles(root)).toEqual(["Reporting", "Weekly export"]);

    openTagFilter(root);
    expect(titles(root)).toEqual(["Payments", "Reporting", "Weekly export"]);
    clickOutline(root, "expand");
    expect(titles(root)).toEqual(["Payments", "Card capture", "Reporting", "Weekly export"]);
  });

  it("collapses the shown level without spending clicks on hidden branches or losing their state", async () => {
    const root = await renderBoard();
    clickTwisty(root, 1);
    clickTwisty(root, 2);
    clickTagOption(root, "Docs");
    clickOutline(root, "expand");

    clickOutline(root, "collapse");
    expect(titles(root)).toEqual(["Reporting"]);
    openTagFilter(root);
    expect(titles(root)).toEqual(["Payments", "Card capture", "Retry on decline", "Reporting"]);
  });
});

describe("projectsView - outline state", () => {
  it("logs each changed level without repeating a boundary decision", async () => {
    const info = vi.fn();
    const root = await renderBoard(
      createContext({ services: createServices({ logger: { info, error: vi.fn() } }) }),
    );
    info.mockClear();

    clickOutline(root, "collapse");
    clickOutline(root, "expand");
    clickOutline(root, "expand");
    clickOutline(root, "expand");
    clickOutline(root, "collapse");
    clickOutline(root, "collapse");
    clickOutline(root, "collapse");

    expect(info.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining("expanded tree level 1"),
      expect.stringContaining("expanded tree level 2"),
      expect.stringContaining("collapsed tree level 2"),
      expect.stringContaining("collapsed tree level 1"),
    ]);
  });

  it("retains the chosen level across a header repaint and refresh", async () => {
    const loadTree = vi.fn(async () => ({
      isTreeQuery: true,
      roots: fixtureRoots(),
      error: null,
    }));
    const root = await renderBoard(createContext({ services: createServices({ loadTree }) }));
    clickOutline(root, "expand");

    root.querySelector<HTMLButtonElement>(".awesomeado-ordering__trigger")!.click();
    root
      .querySelector<HTMLButtonElement>(".awesomeado-ordering__option[data-policy='title']")!
      .click();
    expect(titles(root)).toEqual(["Payments", "Card capture", "Reporting", "Weekly export"]);

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.click();
    await vi.waitFor(() => {
      expect(loadTree).toHaveBeenCalledTimes(2);
      expect(root.querySelector(".awesomeado-projects__header")).not.toBeNull();
    });
    expect(titles(root)).toEqual(["Payments", "Card capture", "Reporting", "Weekly export"]);
    clickOutline(root, "expand");
    expect(titles(root)).toContain("Retry on decline");
  });

  it("names the one-level action in both header tooltips", async () => {
    const root = await renderBoard();

    expect(root.querySelector<HTMLButtonElement>(".awesomeado-projects__expand-all")!.title).toBe(
      "Expand one tree level",
    );
    expect(root.querySelector<HTMLButtonElement>(".awesomeado-projects__collapse-all")!.title).toBe(
      "Collapse one tree level",
    );
  });
});

describe("projectsView - tag filter", () => {
  it("offers every tag worn anywhere in the tree, not just the projects' own", async () => {
    const root = await renderBoard();
    openTagFilter(root);

    expect(tagOptionValues(root)).toEqual(["Api", "Docs", "Platform"]);
  });

  it("offers the tag every project carries nowhere, because it is the query's own condition", async () => {
    const root = await renderBoard();

    // The rows themselves wear no tag pills at all; the vocabulary lives only in the filter.
    expect(root.querySelector(".awesomeado-tag-pill")).toBeNull();

    openTagFilter(root);
    expect(tagOptionValues(root)).not.toContain("Catalog");
  });

  it("narrows the offered tags as the reader types in the quick search", async () => {
    const root = await renderBoard();
    openTagFilter(root);
    const search = root.querySelector<HTMLInputElement>(".awesomeado-tag-filter__search")!;

    search.value = "plat";
    search.dispatchEvent(new Event("input"));

    const shown = tagOptions(root).filter((row) => row.style.display !== "none");
    expect(shown.map((row) => row.querySelector("input")!.value)).toEqual(["Platform"]);
  });

  it("omits Clear from the dropdown because the active Tags button clears the condition", async () => {
    const root = await renderBoard();

    openTagFilter(root);

    expect(root.querySelector(".awesomeado-tag-filter__popup")).not.toBeNull();
    expect(root.querySelector(".awesomeado-tag-filter__clear")).toBeNull();
  });

  it("stays open while several tags are ticked, and leaves the board alone until it closes", async () => {
    const root = await renderBoard();
    openTagFilter(root);

    tagOptionRow(root, "Api").querySelector("input")!.click();
    tagOptionRow(root, "Docs").querySelector("input")!.click();

    expect(root.querySelector(".awesomeado-tag-filter__popup")).not.toBeNull();
    expect(tagOptionRow(root, "Api").querySelector("input")!.checked).toBe(true);
    expect(titles(root)).toEqual(["Payments", "Reporting"]);
  });
});

describe("projectsView - what the tag condition narrows", () => {
  it("keeps a project whose only matching work is buried beneath it", async () => {
    const root = await renderBoard();

    clickTagOption(root, "Api");

    expect(titles(root)).toEqual(["Payments"]);
  });

  it("builds a fresh condition after the active Tags button clears the previous one", async () => {
    const root = await renderBoard();

    clickTagOption(root, "Api");
    expect(titles(root)).toEqual(["Payments"]);

    openTagFilter(root);
    expect(titles(root)).toEqual(["Payments", "Reporting"]);

    openTagFilter(root);
    tagOptionRow(root, "Docs").querySelector("input")!.click();
    dismissPopup();

    expect(titles(root)).toEqual(["Reporting"]);
  });

  it("clears an active condition when the Tags button is pressed", async () => {
    const root = await renderBoard();
    clickTagOption(root, "Api");
    expect(titles(root)).toEqual(["Payments"]);

    openTagFilter(root);

    expect(root.querySelector(".awesomeado-tag-filter__popup")).toBeNull();
    expect(titles(root)).toEqual(["Payments", "Reporting"]);
  });

  it("hides only the items wearing an excluded tag, keeping the project above them", async () => {
    const root = await renderBoard();

    // Only "Weekly export" wears Docs: Reporting itself is not tagged, so it stays listed.
    clickTagExclude(root, "Docs");
    clickOutline(root, "expand");
    clickOutline(root, "expand");

    expect(titles(root)).toEqual(["Payments", "Card capture", "Retry on decline", "Reporting"]);
  });

  it("records the whole condition in force and how much of the query it leaves", async () => {
    const info = vi.fn();
    const root = await renderBoard(
      createContext({ services: createServices({ logger: { info, error: () => undefined } }) }),
    );

    clickTagOption(root, "Api");

    expect(info).toHaveBeenCalledWith(
      "All Projects Catalog View tag filter set to any of [api]: showing 1 of 2 project(s)",
    );
  });

  it("drops a selected tag the refreshed query no longer wears, and says so", async () => {
    const info = vi.fn();
    const loadTree = vi
      .fn()
      .mockResolvedValueOnce({ isTreeQuery: true, roots: FIXTURE_ROOTS, error: null })
      .mockResolvedValue({
        isTreeQuery: true,
        roots: [item({ id: 1, title: "Payments" }), item({ id: 4, title: "Reporting" })],
        error: null,
      });
    const root = await renderBoard(
      createContext({
        services: createServices({ loadTree, logger: { info, error: () => undefined } }),
      }),
    );
    clickTagOption(root, "Api");

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.click();

    await vi.waitFor(() => expect(titles(root)).toEqual(["Payments", "Reporting"]));
    expect(info).toHaveBeenCalledWith(
      "All Projects Catalog View dropped tag filter(s) no item wears any more: api.",
    );
  });
});

describe("projectsView - the tag condition as a shareable link", () => {
  it("opens narrowed by the tags a link requires, whatever their casing", async () => {
    window.history.replaceState({}, "", "/?tags=PLATFORM");

    const root = await renderBoard();

    expect(titles(root)).toEqual(["Payments"]);
  });

  it("opens with the tags a link rules out already excluded", async () => {
    window.history.replaceState({}, "", "/?notTags=platform");

    const root = await renderBoard();

    expect(titles(root)).toEqual(["Reporting"]);
  });

  it("honours a link asking for every tag rather than any of them", async () => {
    window.history.replaceState({}, "", "/?tags=api,docs");
    expect(titles(await renderBoard())).toEqual(["Payments", "Reporting"]);

    window.history.replaceState({}, "", "/?tags=api,docs&tagMatch=all");

    // No single item wears both, so the same two tags now leave nothing standing.
    expect(titles(await renderBoard())).toEqual([]);
  });

  it("names the condition the reader builds, without adding a step to go Back through", async () => {
    const root = await renderBoard();
    const steps = window.history.length;

    openTagFilter(root);
    tagOptionRow(root, "Api").querySelector("input")!.click();
    tagOptionRow(root, "Docs")
      .querySelector<HTMLButtonElement>(".awesomeado-tag-filter__exclude")!
      .click();
    dismissPopup();

    expect(readUrlTagCondition(window.location.search)).toEqual({
      required: new Set(["api"]),
      excluded: new Set(["docs"]),
      matchAll: false,
    });
    expect(window.history.length).toBe(steps);
  });

  it("keeps the parameters Azure DevOps put on the query page", async () => {
    window.history.replaceState({}, "", "/?_a=query");
    const root = await renderBoard();

    clickTagOption(root, "Api");

    expect(new URLSearchParams(window.location.search).get("_a")).toBe("query");
  });

  it("clears the link when the Tags button clears the condition", async () => {
    const root = await renderBoard();
    clickTagOption(root, "Api");

    openTagFilter(root);

    expect(window.location.search).toBe("");
  });

  it("drops a tag this query does not wear, so the link matches the board it opened", async () => {
    window.history.replaceState({}, "", "/?tags=ghost");

    const root = await renderBoard();

    expect(titles(root)).toEqual(["Payments", "Reporting"]);
    expect(window.location.search).toBe("");
  });
});

describe("projectsView - refresh", () => {
  it("re-reads the query in place and keeps the rows the reader had opened", async () => {
    const loadTree = vi
      .fn()
      .mockResolvedValueOnce({ isTreeQuery: true, roots: FIXTURE_ROOTS, error: null })
      .mockResolvedValue({
        isTreeQuery: true,
        roots: [item({ id: 1, title: "Payments (renamed)", children: [item({ id: 2 })] })],
        error: null,
      });
    const root = await renderBoard(createContext({ services: createServices({ loadTree }) }));
    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.click();

    await vi.waitFor(() => expect(titles(root)[0]).toBe("Payments (renamed)"));
    expect(titles(root)).toHaveLength(2);
    expect(loadTree).toHaveBeenCalledTimes(2);
  });

  it("keeps the older board when a refresh fails, then hands over the recorded cause", async () => {
    const openDiagnosticsLog = vi.fn();
    const loadTree = vi
      .fn()
      .mockResolvedValueOnce({ isTreeQuery: true, roots: FIXTURE_ROOTS, error: null })
      .mockRejectedValue(new Error("offline"));
    const root = await renderBoard(
      createContext({ services: createServices({ loadTree, openDiagnosticsLog }) }),
    );

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.click();
    await vi.waitFor(() =>
      expect(
        root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.title,
      ).toContain("older data"),
    );
    expect(titles(root)).toEqual(["Payments", "Reporting"]);

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.click();
    expect(openDiagnosticsLog).toHaveBeenCalledOnce();
    expect(loadTree).toHaveBeenCalledTimes(2);
  });

  it("dismisses the failed-write report, because the re-read replaces what it warned about", async () => {
    const writeField = vi.fn(async () => ({ ok: false, error: "HTTP 400" }));
    const root = await renderBoard(createContext({ services: createServices({ writeField }) }));

    openMenu(projectTitle(root, "Reporting"));
    openSubmenu("Add custom tag");
    clickSubmenuCommand("Add custom tag", "Docs");
    await vi.waitFor(() =>
      expect(root.querySelector(".awesomeado-write-queue-status")!.textContent).toContain(
        "Couldn't save",
      ),
    );

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!.click();

    await vi.waitFor(() =>
      expect(root.querySelector(".awesomeado-write-queue-status")!.textContent).toBe(""),
    );
  });
});

describe("projectsView - Ctrl+click refresh", () => {
  const refreshButton = (root: HTMLElement): HTMLButtonElement =>
    root.querySelector<HTMLButtonElement>(".awesomeado-projects__refresh")!;
  const ctrlClick = (button: HTMLElement): void => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
  };
  const favoritesWith = (status: () => Promise<CatalogFavoritesStatus>) => ({
    status,
    sync: async () => ({ syncId: "sync", removed: [] }),
    restore: async () => ({ restored: [], failed: [] }),
    openSettings: vi.fn(),
  });

  it("discards cached data, re-asks Favorites, and re-reads on a Ctrl+click only", async () => {
    const discardCachedData = vi.fn();
    const status = vi.fn(async () => ({ path: "Work", refusal: null, existing: [] }));
    const loadTree = vi.fn(async () => ({ isTreeQuery: true, roots: FIXTURE_ROOTS, error: null }));
    const root = await renderBoard(
      createContext({
        services: createServices({
          loadTree,
          discardCachedData,
          catalogFavorites: favoritesWith(status),
        }),
      }),
    );
    await vi.waitFor(() => expect(status).toHaveBeenCalledOnce());

    refreshButton(root).click();
    await vi.waitFor(() => expect(loadTree).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(refreshButton(root).disabled).toBe(false));
    expect(discardCachedData).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledOnce();

    ctrlClick(refreshButton(root));

    expect(discardCachedData).toHaveBeenCalledOnce();
    expect(status).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(loadTree).toHaveBeenCalledTimes(3));
  });

  it("re-reads instead of opening Diagnostics when Ctrl+clicked after a failed refresh", async () => {
    const openDiagnosticsLog = vi.fn();
    const discardCachedData = vi.fn();
    const loadTree = vi
      .fn()
      .mockResolvedValueOnce({ isTreeQuery: true, roots: FIXTURE_ROOTS, error: null })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ isTreeQuery: true, roots: FIXTURE_ROOTS, error: null });
    const root = await renderBoard(
      createContext({
        services: createServices({ loadTree, openDiagnosticsLog, discardCachedData }),
      }),
    );
    refreshButton(root).click();
    await vi.waitFor(() => expect(refreshButton(root).title).toContain("older data"));

    ctrlClick(refreshButton(root));

    expect(openDiagnosticsLog).not.toHaveBeenCalled();
    expect(discardCachedData).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(loadTree).toHaveBeenCalledTimes(3));
  });
});

/** Right-click `target` and return the commands the shared menu put on screen. */
function openMenu(target: Element): HTMLButtonElement[] {
  target.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }),
  );
  return [...document.querySelectorAll<HTMLButtonElement>(".awesomeado-item-menu__command")];
}

/** A command's label, without the chevron the menu appends to anything carrying a submenu. */
const commandLabel = (row: HTMLButtonElement): string =>
  (row.textContent ?? "").replace("\u203A", "").trim();

function menuCommand(label: string): HTMLButtonElement {
  const command = [
    ...document.querySelectorAll<HTMLButtonElement>(".awesomeado-item-menu__command"),
  ].find((row) => commandLabel(row) === label);
  if (command === undefined) throw new Error(`Missing menu command "${label}".`);
  return command;
}

/** Open a command's flyout the way a pointer does, and return what it offers. */
function openSubmenu(label: string): string[] {
  const host = menuCommand(label).closest(".awesomeado-item-menu__submenu-host");
  host?.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
  return [
    ...(host?.querySelectorAll<HTMLButtonElement>(
      ".awesomeado-item-menu__submenu .awesomeado-item-menu__command",
    ) ?? []),
  ].map(commandLabel);
}

/** Activate one entry of an already-open flyout. */
function clickSubmenuCommand(parent: string, label: string): void {
  const host = menuCommand(parent).closest(".awesomeado-item-menu__submenu-host");
  const entry = [
    ...(host?.querySelectorAll<HTMLButtonElement>(
      ".awesomeado-item-menu__submenu .awesomeado-item-menu__command",
    ) ?? []),
  ].find((row) => commandLabel(row) === label);
  if (entry === undefined) throw new Error(`Missing submenu command "${label}".`);
  entry.click();
}

const projectTitle = (root: HTMLElement, name: string): HTMLElement =>
  [...root.querySelectorAll<HTMLElement>(".awesomeado-projects__title")].find(
    (title) => title.textContent === name,
  )!;

describe("projectsView - catalog menu", () => {
  it("advertises the title menu with the same cursor the Sprint view uses", async () => {
    const root = await renderBoard();

    expect(root.querySelector<HTMLElement>(".awesomeado-view__title")!.style.cursor).toBe(
      "context-menu",
    );
  });

  it("offers the query URL and adding a project, and nothing that acts on a work item", async () => {
    const root = await renderBoard();

    const labels = openMenu(root.querySelector(".awesomeado-view__title")!).map((row) =>
      row.textContent?.trim(),
    );

    expect(labels).toEqual(["Copy ADO Url", "Add new project", "Sync projects to Favorites"]);
  });

  it("opens the title box above the list, stating what the project will be born with", async () => {
    const root = await renderBoard();

    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Add new project").click();

    const row = root.querySelector(".awesomeado-projects__new")!;
    // The tag is derived from the query's own condition, which is what makes the query return it.
    expect(row.textContent).toContain("tagged Catalog");
    expect(row.compareDocumentPosition(root.querySelector(".awesomeado-projects__list")!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("derives the catalog tag from WIQL even when the query returns only one project", async () => {
    const root = await renderBoard(
      createContext({
        services: createServices({
          loadTree: async () => ({
            isTreeQuery: true,
            roots: [item({ id: 1, title: "Payments", tags: ["Catalog", "Platform"] })],
            error: null,
          }),
          loadQueryDefinition: async () => ({
            wiql: "SELECT [System.Id] FROM WorkItems WHERE [System.Tags] CONTAINS 'Catalog'",
            error: null,
          }),
        }),
      }),
    );

    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Add new project").click();

    expect(root.querySelector(".awesomeado-projects__new")?.textContent).toContain(
      "tagged Catalog",
    );
    openTagFilter(root);
    expect(tagOptionValues(root)).toEqual(["Platform"]);
  });
});

describe("projectsView - Favorites integration", () => {
  it("syncs linked queries at every filtered level and appends the exact live URL", async () => {
    const sync = vi.fn(async () => ({ syncId: "sync", removed: [] }));
    const projectUrl = "https://dev.azure.com/org/other/_queries/query/project-query";
    const root = await renderBoard(
      createContext({
        services: createServices({
          catalogFavorites: {
            status: async () => ({ path: "Work", refusal: null, existing: [] }),
            sync,
            restore: async () => ({ restored: [], failed: [] }),
            openSettings: vi.fn(),
          },
          projectQueries: {
            readLinks: async () => ({
              links: [1, 3, 4, 5].map((workItemId) => ({
                workItemId,
                queryId: `query-${workItemId}`,
                url: `${projectUrl}-${workItemId}`,
                managed: false,
              })),
              error: null,
            }),
            create: async () => ({ ok: true }),
            remove: async () => ({ ok: true }),
          },
        }),
      }),
    );
    clickTagOption(root, "Api");
    expect(titles(root)).toEqual(["Payments"]);
    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Sync projects to Favorites").click();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Sync replaces"));
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "Sync")!
      .click();
    await vi.waitFor(() => expect(sync).toHaveBeenCalledOnce());
    expect(sync).toHaveBeenCalledWith(
      "query-1",
      "Work",
      [
        { title: "Payments", url: `${projectUrl}-1` },
        { title: "Retry on decline", url: `${projectUrl}-3` },
        { title: "All Projects Catalog View", url: window.location.href },
      ],
      [],
    );
    expect(readUrlTagCondition(window.location.search).required).toEqual(new Set(["api"]));
    expect(document.body.textContent).not.toContain("project(s) have no query");
  });
});

describe("projectsView - Favorites availability", () => {
  it("disables Favorites sync with the worker's refusal", async () => {
    const root = await renderBoard(
      createContext({
        services: createServices({
          catalogFavorites: {
            status: async () => ({
              path: "Work",
              refusal: "Favorites access is required.",
              existing: [],
            }),
            sync: async () => ({ syncId: "sync", removed: [] }),
            restore: async () => ({ restored: [], failed: [] }),
            openSettings: vi.fn(),
          },
        }),
      }),
    );

    openMenu(root.querySelector(".awesomeado-view__title")!);
    const command = menuCommand("Sync projects to Favorites");
    expect(command.disabled).toBe(true);
    expect(command.title).toBe("Favorites access is required.");
  });

  it("refreshes Favorites availability on visibility and stops after disposal", async () => {
    const status = vi.fn(async () => ({ path: "Work", refusal: null, existing: [] }));
    const root = await renderBoard(
      createContext({
        services: createServices({
          catalogFavorites: {
            status,
            sync: async () => ({ syncId: "sync", removed: [] }),
            restore: async () => ({ restored: [], failed: [] }),
            openSettings: vi.fn(),
          },
        }),
      }),
    );
    await vi.waitFor(() => expect(status).toHaveBeenCalledOnce());
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(status).toHaveBeenCalledTimes(2));

    projectsView.dispose!(root);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(status).toHaveBeenCalledTimes(2);
  });
});

describe("projectsView - adding a project", () => {
  it("creates the project with the catalog's tag, the binding's area, and the current sprint", async () => {
    const create = vi.fn(async () => ({ ok: true, id: 900, rev: 1 }));
    const loadTree = vi.fn(async () => ({
      isTreeQuery: true,
      roots: FIXTURE_ROOTS,
      error: null,
    }));
    const root = await renderBoard(
      createContext({
        properties: { newProjectAreaPath: "Fabrikam\\Core" },
        services: createServices({
          loadTree,
          createWorkItem: { create },
          loadSprintWindow: async () => ({
            entries: [
              {
                path: "Fabrikam\\Sprint 12",
                name: "Sprint 12",
                label: "Sprint 12",
                relation: "current",
              },
            ],
            currentName: "Sprint 12",
          }),
        }),
      }),
    );

    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Add new project").click();
    // The sprint list is read when the row opens, so the answer is only settled once it lands.
    await vi.waitFor(() =>
      expect(
        root.querySelector<HTMLButtonElement>(".awesomeado-projects__new-sprint__trigger")!
          .disabled,
      ).toBe(false),
    );
    const box = root.querySelector<HTMLInputElement>(".awesomeado-projects__new input")!;
    box.value = "Search";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelectorAll<HTMLButtonElement>(".awesomeado-projects__new button")[0]!.click();

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        type: "Epic",
        title: "Search",
        tags: ["Catalog"],
        areaPath: "Fabrikam\\Core",
        iterationPath: "Fabrikam\\Sprint 12",
      }),
    );
    // Only the query decides what belongs to this catalog, so the board is re-read rather than
    // guessing the new project onto the list.
    await vi.waitFor(() => expect(loadTree).toHaveBeenCalledTimes(2));
  });

  it("prefers the binding's own tags over the ones the query happens to share", async () => {
    const create = vi.fn(async () => ({ ok: true, id: 900, rev: 1 }));
    const root = await renderBoard(
      createContext({
        properties: { newProjectTags: "Initiative, FY26" },
        services: createServices({ createWorkItem: { create } }),
      }),
    );

    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Add new project").click();
    const box = root.querySelector<HTMLInputElement>(".awesomeado-projects__new input")!;
    box.value = "Search";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLButtonElement>(".awesomeado-projects__new button")!.click();

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          tags: ["Initiative", "FY26"],
          areaPath: null,
          iterationPath: null,
        }),
      ),
    );
  });
});

describe("projectsView - adding a project outcomes", () => {
  it("keeps the box open when Azure DevOps refuses the creation", async () => {
    const create = vi.fn(async () => ({ ok: false, error: "HTTP 403" }));
    const root = await renderBoard(
      createContext({ services: createServices({ createWorkItem: { create } }) }),
    );

    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Add new project").click();
    const box = root.querySelector<HTMLInputElement>(".awesomeado-projects__new input")!;
    box.value = "Search";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLButtonElement>(".awesomeado-projects__new button")!.click();

    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(root.querySelector(".awesomeado-projects__new")).not.toBeNull();
  });

  it("abandons the row when the reader cancels", async () => {
    const root = await renderBoard();

    openMenu(root.querySelector(".awesomeado-view__title")!);
    menuCommand("Add new project").click();
    [...root.querySelectorAll<HTMLButtonElement>(".awesomeado-projects__new button")]
      .find((button) => button.textContent === "Cancel")!
      .click();

    expect(root.querySelector(".awesomeado-projects__new")).toBeNull();
  });
});

describe("projectsView - project menu", () => {
  it("offers the shared item commands plus the catalog's own", async () => {
    const root = await renderBoard();

    const labels = openMenu(projectTitle(root, "Payments")).map(commandLabel);

    expect(labels).toEqual([
      "Copy Item ID",
      "Copy ADO Url",
      "Open in ADO",
      "Update title",
      "Update description",
      "Update parent",
      "View all notes",
      "Add custom tag",
      "Clear custom tag",
      "Add deliverable",
      "Create Project Query",
      "Mark completed",
    ]);
  });

  it("offers a tracking query on work beneath a project, but never retires it from here", async () => {
    const root = await renderBoard();

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();
    const labels = openMenu(projectTitle(root, "Card capture")).map(commandLabel);

    expect(labels).toContain("Create Project Query");
    expect(labels).not.toContain("Mark completed");
  });

  it("never offers to clear the tag that keeps the project in this catalog", async () => {
    const root = await renderBoard();

    openMenu(projectTitle(root, "Payments"));

    const offered = openSubmenu("Clear custom tag");
    expect(offered).toContain("Platform");
    expect(offered).not.toContain("Catalog");
  });

  it("says a project with no tags of its own has nothing to clear", async () => {
    const root = await renderBoard();

    openMenu(projectTitle(root, "Reporting"));

    expect(menuCommand("Clear custom tag").title).toContain("no tag of its own");
  });

  it("writes a tag picked from the catalog's own vocabulary", async () => {
    const writeField = vi.fn(async () => ({ ok: true, rev: 2 }));
    const root = await renderBoard(createContext({ services: createServices({ writeField }) }));

    openMenu(projectTitle(root, "Reporting"));
    openSubmenu("Add custom tag");
    clickSubmenuCommand("Add custom tag", "Docs");

    await vi.waitFor(() =>
      expect(writeField).toHaveBeenCalledWith(
        expect.objectContaining({ field: "System.Tags", value: "Catalog; Docs" }),
      ),
    );
  });
});

/** The inline box a milestone's title is typed into, which lives inside its project's branch. */
const milestoneBox = (root: HTMLElement): HTMLElement | null =>
  root.querySelector(".awesomeado-projects__children .awesomeado-new-item");

/** Type a title into an open inline box and press its add button. */
function submitNewItem(box: HTMLElement, title: string): void {
  const input = box.querySelector<HTMLInputElement>("input")!;
  input.value = title;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  box.querySelector<HTMLButtonElement>("button")!.click();
}

describe("projectsView - adding a nested milestone", () => {
  it("offers the command on a planning row nested beneath another result", async () => {
    const nested = item({ id: 2, title: "Checkout" });
    const root = await renderBoard(
      createContext({
        services: createServices({
          loadTree: async () => ({
            isTreeQuery: true,
            roots: [item({ id: 1, title: "Payments", children: [nested] })],
            error: null,
          }),
        }),
      }),
    );

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();

    expect(openMenu(projectTitle(root, "Checkout")).map(commandLabel)).toContain("Add deliverable");
  });
});

describe("projectsView - adding a milestone", () => {
  it("offers the command on a project, but never on a level that holds no deliverables", async () => {
    const root = await renderBoard();

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();

    expect(openMenu(projectTitle(root, "Payments")).map(commandLabel)).toContain("Add deliverable");
    expect(openMenu(projectTitle(root, "Card capture")).map(commandLabel)).not.toContain(
      "Add deliverable",
    );
  });

  it("opens the box inside the project, stating what the milestone will be born with", async () => {
    const root = await renderBoard();

    openMenu(projectTitle(root, "Reporting"));
    menuCommand("Add deliverable").click();

    // The Epic's first configured child type is what a milestone is on this catalog.
    expect(milestoneBox(root)?.textContent).toContain("Created as a Story under Reporting");
    // Its button repeats the command's name rather than the type it will be created as.
    expect(milestoneBox(root)?.querySelector("button")?.textContent).toBe("Add deliverable");
    // The project was closed: opening it is what lets the reader see the box they asked for.
    expect(titles(root)).toContain("Weekly export");
  });

  it("creates it under the project, inheriting where the project sits, then re-reads", async () => {
    const create = vi.fn(async () => ({ ok: true, id: 900, rev: 1 }));
    const roots = [
      item({
        id: 1,
        title: "Payments",
        tags: ["Catalog"],
        areaPath: "Fabrikam\\Core",
        iterationPath: "Fabrikam\\Sprint 12",
      }),
    ];
    const loadTree = vi.fn(async () => ({ isTreeQuery: true, roots, error: null }));
    const root = await renderBoard(
      createContext({ services: createServices({ loadTree, createWorkItem: { create } }) }),
    );

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Add deliverable").click();
    submitNewItem(milestoneBox(root)!, "Phase 2");

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        type: "Story",
        title: "Phase 2",
        tags: [],
        areaPath: "Fabrikam\\Core",
        iterationPath: "Fabrikam\\Sprint 12",
        parentId: 1,
      }),
    );
    // The query is what decides the tree this catalog shows, so its answer is what the board takes.
    await vi.waitFor(() => expect(loadTree).toHaveBeenCalledTimes(2));
  });

  it("keeps the box open when Azure DevOps refuses the creation", async () => {
    const create = vi.fn(async () => ({ ok: false, error: "HTTP 403" }));
    const root = await renderBoard(
      createContext({ services: createServices({ createWorkItem: { create } }) }),
    );

    openMenu(projectTitle(root, "Reporting"));
    menuCommand("Add deliverable").click();
    submitNewItem(milestoneBox(root)!, "Phase 2");

    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(milestoneBox(root)).not.toBeNull();
  });

  it("abandons the box when the reader cancels", async () => {
    const root = await renderBoard();

    openMenu(projectTitle(root, "Reporting"));
    menuCommand("Add deliverable").click();
    [...milestoneBox(root)!.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Cancel")!
      .click();

    expect(milestoneBox(root)).toBeNull();
  });
});

/** The same catalog, but with Story declared as the delivery the team tracks. */
const DELIVERY_TYPES: TypeCatalogEntry[] = TYPES.map((type) =>
  type.name === "Story" ? { ...type, isPrimaryWork: true } : type,
);

/** The form the "Add deliverable" command opens, wherever the menu put it. */
const workItemForm = (): HTMLElement | null => document.querySelector(".awesomeado-new-work-item");

async function renderDeliveryBoard(overrides: Partial<EnhancedViewServices> = {}) {
  return renderBoard(
    createContext({
      services: createServices({
        getTypes: () => DELIVERY_TYPES,
        markerTags: () => ({
          blocked: { tag: "Blocked", commentTag: "[BLOCKED]" },
          blockedByOtherTeam: { tag: "Blocked by another team", commentTag: "[ACCEPTED]" },
          interrupt: { tag: "Interrupt", commentTag: "[ACCEPTED]" },
        }),
        loadSprintWindow: async () => ({
          entries: [
            {
              path: "Fabrikam\\Sprint 5",
              name: "Sprint 5",
              label: "Current - Sprint 5",
              relation: "current" as const,
            },
          ],
          currentName: "Sprint 5",
        }),
        currentUser: { readCurrentUser: async () => null },
        ...overrides,
      }),
    }),
  );
}

describe("projectsView - adding work", () => {
  it("offers the command on the lowest planning level, never on the work beneath it", async () => {
    const root = await renderDeliveryBoard();

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();

    expect(openMenu(projectTitle(root, "Payments")).map(commandLabel)).toContain("Add deliverable");
    expect(openMenu(projectTitle(root, "Card capture")).map(commandLabel)).not.toContain(
      "Add deliverable",
    );
  });

  it("opens the inline box, not the form, while no type is configured as delivery", async () => {
    const root = await renderBoard();

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Add deliverable").click();

    expect(workItemForm()).toBeNull();
    expect(milestoneBox(root)).not.toBeNull();
  });

  it("opens in the middle of the window, saying which item the work is raised under", async () => {
    const root = await renderDeliveryBoard();

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Add deliverable").click();

    expect(document.querySelector(".awesomeado-item-command__title")!.textContent).toBe(
      "Parent: Payments",
    );
    const menu = workItemForm()!.closest<HTMLElement>(".awesomeado-item-menu")!;
    expect(menu.style.transform).toBe("translate(-50%, -50%)");
  });
});

describe("projectsView - creating the described work", () => {
  it("creates the described item in one revision, then re-reads the catalog", async () => {
    const create = vi.fn(async () => ({ ok: true, id: 900, rev: 1 }));
    const loadTree = vi.fn(async () => ({
      isTreeQuery: true,
      roots: [item({ id: 1, title: "Payments", tags: ["Catalog"], areaPath: "Fabrikam\\Core" })],
      error: null,
    }));
    const root = await renderDeliveryBoard({ createWorkItem: { create }, loadTree });

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Add deliverable").click();
    const form = workItemForm()!;
    await vi.waitFor(() =>
      expect(
        form.querySelector<HTMLButtonElement>(".awesomeado-new-work-item__iteration__trigger")!
          .disabled,
      ).toBe(false),
    );
    const title = form.querySelector<HTMLInputElement>(".awesomeado-new-work-item__title")!;
    title.value = "Retry on decline";
    title.dispatchEvent(new Event("input"));
    form.querySelector<HTMLInputElement>(".awesomeado-new-work-item__interrupt")!.click();
    form.querySelector<HTMLButtonElement>(".awesomeado-new-work-item__create")!.click();

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        type: "Story",
        title: "Retry on decline",
        tags: ["Interrupt"],
        areaPath: "Fabrikam\\Core",
        iterationPath: "Fabrikam\\Sprint 5",
        assignedTo: null,
        description: "",
        comment: null,
        parentId: 1,
      }),
    );
    await vi.waitFor(() => expect(loadTree).toHaveBeenCalledTimes(2));
  });

  it("names nothing an exported diagnostics log should not carry", async () => {
    const info = vi.fn();
    const root = await renderDeliveryBoard({ logger: { info, error: () => undefined } });

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Add deliverable").click();
    const form = workItemForm()!;
    const title = form.querySelector<HTMLInputElement>(".awesomeado-new-work-item__title")!;
    title.value = "Retry on decline";
    title.dispatchEvent(new Event("input"));
    form.querySelector<HTMLButtonElement>(".awesomeado-new-work-item__create")!.click();

    await vi.waitFor(() =>
      expect(info.mock.calls.flat().join("\n")).toContain(
        "All Projects Catalog View added Story 900",
      ),
    );
    expect(info.mock.calls.flat().join("\n")).not.toContain("Retry on decline");
  });
});

const LINKED_QUERY_ID = "11111111-2222-3333-4444-555555555555";

const LINKED_QUERY_URL = `https://dev.azure.com/contoso/Fabrikam/_queries/query/${LINKED_QUERY_ID}`;

/** A catalog whose first project already owns a tracking query. */
async function renderLinkedBoard(overrides: Partial<EnhancedViewServices> = {}, managed = true) {
  const remove = vi.fn(async () => ({ ok: true, rev: 3 }));
  const unbind = vi.fn(async () => undefined);
  const writeField = vi.fn(async () => ({ ok: true, rev: 2 }));
  const root = await renderBoard(
    createContext({
      services: createServices({
        writeField,
        projectQueries: {
          readLinks: async () => ({
            links: [
              {
                workItemId: 1,
                queryId: LINKED_QUERY_ID,
                url: LINKED_QUERY_URL,
                managed,
              },
            ],
            error: null,
          }),
          create: async () => ({ ok: true }),
          remove,
        },
        queryBindings: { bind: async () => undefined, unbind },
        ...overrides,
      }),
    }),
  );
  return { root, remove, unbind, writeField };
}

/** One answer in the completion confirmation. */
function completionAnswer(label: string): HTMLButtonElement {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(".awesomeado-project-complete button"),
  ].find((candidate) => candidate.textContent === label);
  if (button === undefined) throw new Error(`Missing completion answer "${label}".`);
  return button;
}

describe("projectsView - clearing project queries", () => {
  it.each([1, 2])(
    "clears a linked item at hierarchy level %s without completing it",
    async (workItemId) => {
      let linked = true;
      const remove = vi.fn(async () => {
        linked = false;
        return { ok: true, rev: 3 };
      });
      const unbind = vi.fn(async () => undefined);
      const writeField = vi.fn(async () => ({ ok: true }));
      const root = await renderBoard(
        createContext({
          services: createServices({
            writeField,
            projectQueries: {
              readLinks: async () => ({
                links: linked
                  ? [
                      {
                        workItemId,
                        queryId: LINKED_QUERY_ID,
                        url: LINKED_QUERY_URL,
                        managed: false,
                      },
                    ]
                  : [],
                error: null,
              }),
              create: async () => ({ ok: true }),
              remove,
            },
            queryBindings: { bind: async () => undefined, unbind },
          }),
        }),
      );
      root.querySelector<HTMLButtonElement>(".awesomeado-projects__expand-all")!.click();
      const title = workItemId === 1 ? "Payments" : "Card capture";
      openMenu(projectTitle(root, title));
      menuCommand("Clear project query").click();
      await vi.waitFor(() => expect(unbind).toHaveBeenCalledWith(LINKED_QUERY_ID));
      expect(remove).toHaveBeenCalledWith({
        projectId: workItemId,
        queryId: LINKED_QUERY_ID,
        rev: 1,
      });
      expect(writeField).not.toHaveBeenCalled();
      await vi.waitFor(() => {
        expect(openMenu(projectTitle(root, title)).map(commandLabel)).not.toContain(
          "Clear project query",
        );
      });
    },
  );
});

describe("projectsView - query clearing failures", () => {
  it("retains the binding and linked-row command when removal fails", async () => {
    const remove = vi.fn(async () => ({ ok: false, error: "HTTP 403" }));
    const unbind = vi.fn(async () => undefined);
    const { root } = await renderLinkedBoard({
      projectQueries: {
        readLinks: async () => ({
          links: [
            { workItemId: 1, queryId: LINKED_QUERY_ID, url: LINKED_QUERY_URL, managed: true },
          ],
          error: null,
        }),
        create: async () => ({ ok: true }),
        remove,
      },
      queryBindings: { bind: async () => undefined, unbind },
    });
    openMenu(projectTitle(root, "Payments"));
    menuCommand("Clear project query").click();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
    await vi.waitFor(() =>
      expect(root.querySelector(".awesomeado-project-query-status")?.textContent).toBe(
        "Could not clear project query: HTTP 403",
      ),
    );
    expect(root.querySelector(".awesomeado-project-query-status")?.getAttribute("role")).toBe(
      "alert",
    );
    expect(unbind).not.toHaveBeenCalled();
    expect(openMenu(projectTitle(root, "Payments")).map(commandLabel)).toContain(
      "Clear project query",
    );
  });

  it("logs a rejected binding cleanup", async () => {
    const error = new Error("storage unavailable");
    const logger = { info: vi.fn(), error: vi.fn() };
    const { root } = await renderLinkedBoard({
      logger,
      queryBindings: {
        bind: async () => undefined,
        unbind: async () => {
          throw error;
        },
      },
    });
    openMenu(projectTitle(root, "Payments"));
    menuCommand("Clear project query").click();
    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith("Could not clear project query for item 1", error),
    );
  });
});

describe("projectsView - project lifecycle", () => {
  it("disables creating a query for a project that already has one", async () => {
    const { root } = await renderLinkedBoard();

    openMenu(projectTitle(root, "Payments"));

    expect(menuCommand("Create Project Query").disabled).toBe(true);
    expect(menuCommand("Clear project query").disabled).toBe(false);
    expect(menuCommand("Create Project Query").title).toContain("already has a tracking query");
    // A project with no query still gets the offer.
    const unlinkedCommands = openMenu(projectTitle(root, "Reporting"));
    expect(menuCommand("Create Project Query").disabled).toBe(false);
    expect(unlinkedCommands.map(commandLabel)).not.toContain("Clear project query");
  });

  it("creates the query in the catalog's own folder and binds it to Project Tracking", async () => {
    const create = vi.fn(async () => ({
      ok: true,
      queryId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      rev: 5,
    }));
    const bind = vi.fn(async () => undefined);
    const loadTree = vi.fn(async () => ({
      isTreeQuery: true,
      roots: FIXTURE_ROOTS,
      error: null,
      folderPath: [{ label: "Team A", path: "Shared Queries/Team A" }],
    }));
    const root = await renderBoard(
      createContext({
        services: createServices({
          loadTree,
          projectQueries: {
            readLinks: async () => ({ links: [], error: null }),
            create,
            remove: async () => ({ ok: true }),
          },
          queryBindings: { bind, unbind: async () => undefined },
        }),
      }),
    );

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Create Project Query").click();

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        projectId: 1,
        projectTitle: "Payments",
        rev: 1,
        folderPath: "Shared Queries/Team A",
      }),
    );
    await vi.waitFor(() =>
      expect(bind).toHaveBeenCalledWith("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", {
        view: "projectTracking",
        properties: {},
        name: "Payments",
      }),
    );
  });
});

describe("projectsView - project query folder", () => {
  it("creates a project query in the folder configured on the catalog binding", async () => {
    const create = vi.fn(async () => ({ ok: true, queryId: "query-2", rev: 2 }));
    const root = await renderBoard(
      createContext({
        properties: { projectQueryFolder: "Shared Queries/Delivery" },
        services: createServices({
          projectQueries: {
            readLinks: async () => ({ links: [], error: null }),
            create,
            remove: async () => ({ ok: true }),
          },
        }),
      }),
    );

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Create Project Query").click();

    await vi.waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ folderPath: "Shared Queries/Delivery" }),
      ),
    );
  });
});

describe("projectsView - project completion", () => {
  it("completes the project without touching a query when the reader declines", async () => {
    const { root, remove, writeField } = await renderLinkedBoard();

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Mark completed").click();
    completionAnswer("Complete").click();

    await vi.waitFor(() =>
      expect(writeField).toHaveBeenCalledWith(
        expect.objectContaining({ field: "System.State", value: "Closed" }),
      ),
    );
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("projectsView - retiring a project", () => {
  it("unlinks, deletes and unbinds the query when the reader asks for it", async () => {
    const { root, remove, unbind } = await renderLinkedBoard();

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Mark completed").click();
    completionAnswer("Complete and delete query").click();

    await vi.waitFor(() =>
      expect(remove).toHaveBeenCalledWith({
        projectId: 1,
        queryId: LINKED_QUERY_ID,
        rev: 2,
      }),
    );
    // The binding is dropped only once the query is actually gone.
    await vi.waitFor(() => expect(unbind).toHaveBeenCalledWith(LINKED_QUERY_ID));
  });

  it("offers no query cleanup for a project that owns none", async () => {
    const root = await renderBoard();

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Mark completed").click();

    const panel = document.querySelector(".awesomeado-project-complete")!;
    expect(panel.textContent).toContain("no tracking query to clean up");
    expect([...panel.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      "Complete",
      "Cancel",
    ]);
  });
});

describe("projectsView - a query linked outside this extension", () => {
  it("opens it from the project row, at the address Azure DevOps stores", async () => {
    const { root } = await renderLinkedBoard({}, false);

    const link = root.querySelector<HTMLAnchorElement>(".awesomeado-projects__query-link")!;
    expect(link.tagName).toBe("A");
    expect(link.href).toBe(LINKED_QUERY_URL);
  });

  it("still refuses to create a second query beside it", async () => {
    const { root } = await renderLinkedBoard({}, false);

    openMenu(projectTitle(root, "Payments"));

    expect(menuCommand("Create Project Query").disabled).toBe(true);
  });

  it("never offers to delete a query somebody else saved", async () => {
    const { root, remove } = await renderLinkedBoard({}, false);

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Mark completed").click();

    const panel = document.querySelector(".awesomeado-project-complete")!;
    expect(panel.textContent).toContain("linked outside AwesomeADO");
    expect([...panel.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      "Complete",
      "Cancel",
    ]);
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("projectsView - unreadable query links", () => {
  /** A catalog whose query-link read was refused, so no project's query can be named. */
  async function renderUnreadableBoard(): Promise<HTMLElement> {
    return renderBoard(
      createContext({
        services: createServices({
          projectQueries: {
            readLinks: async () => ({ links: [], error: "HTTP 403" }),
            create: async () => ({ ok: true, queryId: "query-2", rev: 2 }),
            remove: async () => ({ ok: true, rev: 3 }),
          },
        }),
      }),
    );
  }

  it("never claims there is nothing to clean up when it could not ask", async () => {
    const root = await renderUnreadableBoard();

    openMenu(projectTitle(root, "Payments"));
    menuCommand("Mark completed").click();

    const panel = document.querySelector(".awesomeado-project-complete")!;
    expect(panel.textContent).toContain("could not be asked");
    expect(panel.textContent).not.toContain("no tracking query to clean up");
  });

  it("refuses to create a second query it cannot rule out already existing", async () => {
    const root = await renderUnreadableBoard();

    openMenu(projectTitle(root, "Payments"));

    expect(menuCommand("Create Project Query").disabled).toBe(true);
    expect(menuCommand("Create Project Query").title).toContain("could not be asked");
  });
});

describe("projectsView - reordering projects", () => {
  it("makes a project title a drag handle under the backlog-rank ordering", async () => {
    const root = await renderBoard();

    expect(projectTitle(root, "Payments").draggable).toBe(true);
    expect(projectTitle(root, "Payments").style.cursor).toBe("grab");
  });

  it("leaves titles alone under a derived ordering, which a move would only undo", async () => {
    const root = await renderBoard(createContext({ properties: { orderingPolicy: "title" } }));

    expect(projectTitle(root, "Payments").draggable).toBe(false);
  });

  it("only the projects are draggable, never the work beneath them", async () => {
    const root = await renderBoard();

    root.querySelector<HTMLButtonElement>(".awesomeado-projects__twisty")!.click();

    expect(projectTitle(root, "Card capture").draggable).toBe(false);
  });

  it("re-ranks a dropped project against the team's backlog and repaints from ADO's answer", async () => {
    const reorderItem = vi.fn(async () => ({ ok: true, order: 0, rev: 2 }));
    const root = await renderBoard(createContext({ services: createServices({ reorderItem }) }));

    dragProject(projectTitle(root, "Reporting"), projectTitle(root, "Payments"));

    await vi.waitFor(() =>
      expect(reorderItem).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 4,
          parentId: 0,
          currentParentId: 0,
          previousId: 0,
          nextId: 1,
          siblingIds: [4, 1],
          team: "team-guid",
        }),
      ),
    );
    await vi.waitFor(() => expect(titles(root)).toEqual(["Reporting", "Payments"]));
  });

  it("refuses a move with no configured team rather than ranking against the wrong backlog", async () => {
    const reorderItem = vi.fn(async () => ({ ok: true }));
    const error = vi.fn();
    const root = await renderBoard(
      createContext({
        services: createServices({
          reorderItem,
          currentTeam: () => null,
          logger: { info: () => undefined, error },
        }),
      }),
    );

    dragProject(projectTitle(root, "Reporting"), projectTitle(root, "Payments"));

    expect(reorderItem).not.toHaveBeenCalled();
    expect(error.mock.calls[0]?.[0]).toContain("no team is configured");
  });
});

/** Drag `source`'s title onto the top half of `target`'s row, which is what plans a move above it. */
function dragProject(source: HTMLElement, target: HTMLElement): void {
  const values = new Map<string, string>();
  const dataTransfer = {
    effectAllowed: "none",
    dropEffect: "none",
    setData: (type: string, value: string) => values.set(type, value),
    getData: (type: string) => values.get(type) ?? "",
    setDragImage: vi.fn(),
  } as unknown as DataTransfer;
  dispatchDrag(source, "dragstart", dataTransfer, 0);
  const row = target.closest<HTMLElement>(".awesomeado-projects__row")!;
  // jsdom lays nothing out, so the row's midpoint has to be stated for "above" to mean anything.
  row.getBoundingClientRect = () => ({ top: 0, height: 20, bottom: 20 }) as DOMRect;
  dispatchDrag(row, "dragover", dataTransfer, 2);
  dispatchDrag(row, "drop", dataTransfer, 2);
}

function dispatchDrag(
  target: HTMLElement,
  type: string,
  dataTransfer: DataTransfer,
  clientY: number,
): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  Object.defineProperty(event, "clientY", { value: clientY });
  target.dispatchEvent(event);
}
