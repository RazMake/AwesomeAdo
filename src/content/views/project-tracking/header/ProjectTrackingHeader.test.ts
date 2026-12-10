import { describe, expect, it } from "vitest";

import { renderEtaBadge } from "../../../../common/view-common/control/EtaBadge/EtaBadge";

import {
  renderProjectTrackingHeader,
  type ProjectTrackingHeaderOptions,
} from "./ProjectTrackingHeader";

// Shared across the sibling describes below so each split group reuses one fixture builder with
// zero duplication (jscpd threshold is 0).
const now = new Date("2026-07-24T10:00:00-07:00");

function baseOptions(
  overrides: Partial<ProjectTrackingHeaderOptions> = {},
): ProjectTrackingHeaderOptions {
  const techLead = document.createElement("div");
  techLead.className = "awesomeado-tracking__techlead";
  techLead.textContent = "TechLead: Alice Smith";

  const sprintPicker = document.createElement("div");
  sprintPicker.className = "awesomeado-sprint-picker";

  const areaPathFilter = document.createElement("div");
  areaPathFilter.className = "awesomeado-area-filter";

  const assignedToFilter = document.createElement("div");
  assignedToFilter.className = "awesomeado-assignee-filter";

  const tagFilter = document.createElement("div");
  tagFilter.className = "awesomeado-tag-filter";

  const resolvedFilter = document.createElement("div");
  resolvedFilter.className = "awesomeado-resolved-filter";

  const orderingPicker = document.createElement("span");
  orderingPicker.className = "awesomeado-ordering";

  return {
    breadcrumbs: [],
    title: "Platform Modernization",
    titleColor: null,
    techLead,
    eta: renderEtaBadge(document, { eta: null, now }),
    areaPathFilter,
    assignedToFilter,
    tagFilter,
    resolvedFilter,
    sprintPicker,
    orderingPicker,
    ...overrides,
  };
}

// Collapsing the breadcrumb DOM lookups into one helper keeps the assertion-heavy breadcrumb test
// below the complexity ceiling without dropping any of the checks it makes.
function readBreadcrumbNav(element: Element): {
  nav: Element | null;
  links: HTMLAnchorElement[];
  separators: NodeListOf<Element> | undefined;
} {
  const nav = element.querySelector(".awesomeado-breadcrumbs");
  const links = Array.from(
    nav?.querySelectorAll<HTMLAnchorElement>(".awesomeado-breadcrumb") ?? [],
  );
  return { nav, links, separators: nav?.querySelectorAll(".awesomeado-breadcrumb-sep") };
}

describe("renderProjectTrackingHeader - title & controls", () => {
  it("puts Sprint first, followed by expand and collapse", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    expect(element.className).toBe("awesomeado-tracking__header");
    const title = element.querySelector(".awesomeado-tracking__title");
    expect(title?.textContent).toBe("Platform Modernization");
    const sprint = element.querySelector(".awesomeado-sprint-picker");
    const expand = element.querySelector(".awesomeado-tracking__expand-all");
    const collapse = element.querySelector(".awesomeado-tracking__collapse-all");
    expect(sprint?.nextElementSibling).toBe(expand);
    expect(expand?.nextElementSibling).toBe(collapse);
  });

  it("groups the narrowing filters immediately left of Refresh at the right edge", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    const filters = element.querySelector<HTMLElement>(".awesomeado-tracking__header-filters");
    const resolvedOnly = filters?.querySelector(".awesomeado-resolved-filter");
    const assignedTo = filters?.querySelector(".awesomeado-assignee-filter");
    expect(resolvedOnly?.nextElementSibling).toBe(assignedTo);
    expect(filters?.querySelector(".awesomeado-area-filter")).toBeTruthy();
    expect(filters?.querySelector(".awesomeado-sprint-picker")).toBeNull();
    expect(filters?.lastElementChild).toBe(element.querySelector(".awesomeado-tracking__refresh"));
    expect(filters?.style.marginLeft).toBe("auto");
  });

  it("puts the Tags filter last among the narrowing filters, right before Refresh", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    const tags = element.querySelector(".awesomeado-tag-filter")!;
    expect(tags.previousElementSibling).toBe(element.querySelector(".awesomeado-area-filter"));
    expect(tags.nextElementSibling).toBeNull();
    expect(tags.parentElement!.nextElementSibling).toBe(
      element.querySelector(".awesomeado-tracking__refresh"),
    );
  });

  it("applies the title color when provided", () => {
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({ titleColor: "#ff6b6b" }),
    );

    const title = element.querySelector(".awesomeado-tracking__title");
    const style = title?.getAttribute("style") ?? "";
    expect(style.includes("#ff6b6b") || style.includes("rgb(255, 107, 107)")).toBe(true);
  });

  it("shows the extension version in the top corner, just left of the ordering picker", () => {
    const orderingPicker = document.createElement("span");
    orderingPicker.className = "awesomeado-ordering";

    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({ extensionVersion: "0.3.42", orderingPicker }),
    );

    const corner = element.querySelector(".awesomeado-tracking__header-corner");
    const version = corner?.querySelector<HTMLElement>(".awesomeado-version");
    expect(version?.textContent).toBe("v 0.3");
    expect(version?.nextElementSibling).toBe(orderingPicker);
    // Spaced apart on purpose: flush together, a link to the store and a control that changes the
    // board would read as one thing.
    expect(version?.style.marginRight).toBe("16px");
  });

  it("leaves the corner to the ordering picker alone when no version is supplied", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    expect(element.querySelector(".awesomeado-version")).toBeNull();
  });

  it("reports a right-click on the title so the view can offer the root item's menu", () => {
    const seen: MouseEvent[] = [];
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({ onTitleContextMenu: (event) => seen.push(event) }),
    );

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    element.querySelector(".awesomeado-tracking__title")!.dispatchEvent(event);

    expect(seen).toEqual([event]);
  });

  it("leaves a right-click on the title alone when no menu is offered", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    element.querySelector(".awesomeado-tracking__title")!.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});

describe("renderProjectTrackingHeader - tech lead & ETA", () => {
  it("mounts the Tech Lead control and the ETA badge on the same line", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    const techLeadRow = element.querySelector(".awesomeado-tracking__techlead-row");
    expect(techLeadRow?.querySelector(".awesomeado-tracking__techlead")).toBeTruthy();
    expect(techLeadRow?.querySelector(".awesomeado-eta")).toBeTruthy();
  });

  it("renders the ETA badge inside the header when an ETA is set", () => {
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({ eta: renderEtaBadge(document, { eta: "2026-08-10T00:00:00-07:00", now }) }),
    );

    const eta = element.querySelector(".awesomeado-tracking__header .awesomeado-eta");
    expect(eta?.textContent).toContain("ETA 08/10/2026");
  });
});

describe("renderProjectTrackingHeader - breadcrumbs", () => {
  it("omits the breadcrumb row when there are no parent folders", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions({ breadcrumbs: [] }));

    expect(element.querySelector(".awesomeado-breadcrumbs")).toBeNull();
  });

  it("renders clickable breadcrumb links with separators between segments", () => {
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({
        breadcrumbs: [
          { label: "Shared Queries", url: "https://dev.azure.com/org/proj/_queries/all" },
          { label: "Release 1", url: "https://dev.azure.com/org/proj/_queries/folder/r1" },
        ],
      }),
    );

    const { nav, links, separators } = readBreadcrumbNav(element);
    expect(nav).toBeTruthy();
    expect(nav?.getAttribute("aria-label")).toBe("Query folder");

    expect(links.length).toBe(2);
    expect(links[0]?.textContent).toBe("Shared Queries");
    expect(links[0]?.href).toContain("_queries/all");
    expect(links[1]?.textContent).toBe("Release 1");

    // One separator sits between the two segments.
    expect(separators?.length).toBe(1);
  });
});

describe("renderProjectTrackingHeader - ordering picker", () => {
  it("pins the ordering picker to the top-right corner, above every other band", () => {
    const orderingPicker = document.createElement("span");
    orderingPicker.className = "awesomeado-ordering";

    const { element } = renderProjectTrackingHeader(document, baseOptions({ orderingPicker }));

    const topRow = element.querySelector(".awesomeado-tracking__header-top");
    expect(topRow?.contains(orderingPicker)).toBe(true);
    // The picker shares a right-pushed group with the write-queue status; `margin-left:auto` on that
    // group is what pins the pair to the right edge, and the picker is its LAST child so the glyph
    // holds the same corner position whether or not a save is in flight.
    const corner = element.querySelector<HTMLElement>(".awesomeado-tracking__header-corner");
    expect(corner?.style.marginLeft).toBe("auto");
    expect(corner?.lastElementChild).toBe(orderingPicker);
    // The band it sits in is the tile's FIRST row, so "top-right corner" is literal.
    expect(element.children[0]).toBe(topRow);
  });

  it("keeps the ordering picker in the corner when the query sits in no folder", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions({ breadcrumbs: [] }));

    const topRow = element.querySelector(".awesomeado-tracking__header-top");
    expect(topRow?.querySelector(".awesomeado-ordering")).toBeTruthy();
  });
});

describe("renderProjectTrackingHeader - controls & write status", () => {
  it("exposes expand-all and collapse-all buttons carrying the board's wiring classes", () => {
    const { element, expandAllButton, collapseAllButton } = renderProjectTrackingHeader(
      document,
      baseOptions(),
    );

    expect(expandAllButton.className).toBe("awesomeado-tracking__expand-all");
    expect(collapseAllButton.className).toBe("awesomeado-tracking__collapse-all");
    expect(element.querySelector(".awesomeado-tracking__expand-all")).toBe(expandAllButton);
    expect(element.querySelector(".awesomeado-tracking__collapse-all")).toBe(collapseAllButton);
  });

  it("still renders when no Tech Lead control is supplied", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions({ techLead: null }));

    const techLeadRow = element.querySelector(".awesomeado-tracking__techlead-row");
    expect(techLeadRow?.querySelector(".awesomeado-tracking__techlead")).toBeNull();
    // The ETA badge is still on the tech-lead line even without a Tech Lead control.
    expect(techLeadRow?.querySelector(".awesomeado-eta")).toBeTruthy();
  });

  it("mounts the write-queue status indicator beside the ordering picker in the top corner", () => {
    const writeQueueStatus = document.createElement("span");
    writeQueueStatus.className = "awesomeado-write-queue-status";

    const { element } = renderProjectTrackingHeader(document, baseOptions({ writeQueueStatus }));

    const corner = element.querySelector(".awesomeado-tracking__header-corner");
    expect(corner?.contains(writeQueueStatus)).toBe(true);
    // The status sits BEFORE the ordering glyph, so the glyph keeps the same corner position whether
    // or not a save is in flight.
    const cornerChildren = [...(corner?.children ?? [])];
    expect(cornerChildren.indexOf(writeQueueStatus)).toBeLessThan(cornerChildren.length - 1);
  });

  it("reserves the top band's height so showing the status cannot resize the header", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    // The indicator shows and hides itself as saves come and go; without a reserved row that would
    // grow and shrink the sticky header on every edit, shoving the whole board down and back.
    const topRow = element.querySelector<HTMLElement>(".awesomeado-tracking__header-top");
    expect(topRow?.style.minHeight).toBe("24px");
  });

  it("still renders the corner when no indicator is supplied", () => {
    const { element } = renderProjectTrackingHeader(document, baseOptions());

    const corner = element.querySelector(".awesomeado-tracking__header-corner");
    expect(corner?.querySelector(".awesomeado-write-queue-status")).toBeNull();
    // The ordering glyph belongs in that corner whether or not anything is saving.
    expect(corner?.children).toHaveLength(1);
  });
});

describe("renderProjectTrackingHeader - top band layout", () => {
  /** A stand-in for the real write-queue status; the header only lays whatever it is handed out. */
  function writeQueueStatusStub(): HTMLElement {
    const status = document.createElement("span");
    status.className = "awesomeado-write-queue-status";
    return status;
  }

  it("keeps the corner group last in the band so the folder trail stays on the left", () => {
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({
        breadcrumbs: [
          { label: "Shared Queries", url: "https://dev.azure.com/org/proj/_queries/all" },
        ],
        writeQueueStatus: writeQueueStatusStub(),
      }),
    );

    const topRow = element.querySelector(".awesomeado-tracking__header-top");
    expect(topRow?.firstElementChild).toBe(element.querySelector(".awesomeado-breadcrumbs"));
    expect(topRow?.lastElementChild).toBe(
      element.querySelector(".awesomeado-tracking__header-corner"),
    );
  });

  it("reserves the band's height even when a write-queue status is supplied", () => {
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({ writeQueueStatus: writeQueueStatusStub() }),
    );

    // The reservation has to be unconditional: the status appears and disappears with every save,
    // and a band sized to its current contents would grow and shrink the sticky header underneath
    // the reader. Sizing it only in the empty case would leave exactly that flicker in place.
    const topRow = element.querySelector<HTMLElement>(".awesomeado-tracking__header-top");
    expect(topRow?.style.minHeight).toBe("24px");
  });

  it("no longer emits a separate write-status row", () => {
    const { element } = renderProjectTrackingHeader(
      document,
      baseOptions({ writeQueueStatus: writeQueueStatusStub() }),
    );

    // The status moved into the top band; a leftover row would reserve dead vertical space in a
    // header that is pinned over the board.
    expect(element.querySelector(".awesomeado-tracking__write-status-row")).toBeNull();
  });
});

describe("renderProjectTrackingHeader - narrow layout", () => {
  it("wraps complete controls instead of squeezing their labels", () => {
    const options = baseOptions();
    options.resolvedFilter.textContent = "Done Normal Only Hide";
    const { element } = renderProjectTrackingHeader(document, options);

    const main = element.querySelector<HTMLElement>(".awesomeado-tracking__header-main");
    const filters = element.querySelector<HTMLElement>(".awesomeado-tracking__header-filters");
    const narrowing = element.querySelector<HTMLElement>(".awesomeado-tracking__header-narrowing");
    expect(main?.style.flexWrap).toBe("wrap");
    expect(filters?.style.flexWrap).toBe("wrap");
    expect(narrowing?.style.flexWrap).toBe("wrap");
    expect(options.resolvedFilter.style.whiteSpace).toBe("nowrap");
    expect(options.resolvedFilter.style.flex).toBe("0 0 auto");
  });
});

describe("renderProjectTrackingHeader - refresh button", () => {
  it("puts refresh last at the right edge, after the narrowing filters", () => {
    const { element, expandAllButton, collapseAllButton, refreshButton } =
      renderProjectTrackingHeader(document, baseOptions());

    expect(refreshButton.element.className).toBe("awesomeado-tracking__refresh");
    expect(refreshButton.element.parentElement?.className).toBe(
      "awesomeado-tracking__header-filters",
    );
    expect(refreshButton.element.parentElement?.lastElementChild).toBe(refreshButton.element);
    expect(refreshButton.element.parentElement).not.toBe(expandAllButton.parentElement);
    expect(expandAllButton.nextElementSibling).toBe(collapseAllButton);
    expect(refreshButton.element.style.marginLeft).toBe("0px");
    expect(element.querySelector(".awesomeado-tracking__refresh")).toBe(refreshButton.element);
  });

  it("starts idle, describing itself so the icon is not the only explanation", () => {
    const { refreshButton } = renderProjectTrackingHeader(document, baseOptions());

    // Drawn geometry, not the ⟳ character: a text glyph is placed by the font's baseline, so it
    // lands off-centre in the square button by an amount that differs per platform font.
    const icon = refreshButton.element.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon!.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(icon!.getAttribute("aria-hidden")).toBe("true");
    expect(refreshButton.element.disabled).toBe(false);
    expect(refreshButton.element.title).toContain("Refresh");
    expect(refreshButton.element.getAttribute("aria-label")).toContain("Refresh");
    expect(refreshButton.element.getAttribute("aria-busy")).toBe("false");
  });

  it("blocks a second press while a re-read is running, then re-enables", () => {
    const { refreshButton } = renderProjectTrackingHeader(document, baseOptions());

    refreshButton.setBusy(true);
    expect(refreshButton.element.disabled).toBe(true);
    expect(refreshButton.element.getAttribute("aria-busy")).toBe("true");
    expect(refreshButton.element.title).toBe("Refreshing…");

    refreshButton.setBusy(false);
    expect(refreshButton.element.disabled).toBe(false);
    expect(refreshButton.element.getAttribute("aria-busy")).toBe("false");
  });

  it("reports a failed re-read on the button itself, and clears it again", () => {
    const { refreshButton } = renderProjectTrackingHeader(document, baseOptions());
    const idleColor = refreshButton.element.style.color;
    expect(idleColor).toBe("var(--success-foreground)");
    expect(refreshButton.element.style.borderColor).toBe("var(--control-border-strong)");

    refreshButton.setFailed(true);
    // Reported in place rather than by adding a chip: the band's height is pinned, so growing one
    // would shove the whole board down at the worst possible moment.
    expect(refreshButton.element.title).toContain("older data");
    expect(refreshButton.element.style.color).toBe("var(--palette-error-text)");
    expect(refreshButton.element.style.borderColor).toBe("var(--palette-error-text)");
    expect(refreshButton.element.disabled).toBe(false);

    refreshButton.setFailed(false);
    expect(refreshButton.element.title).toContain("Refresh");
    expect(refreshButton.element.style.color).toBe(idleColor);
    expect(refreshButton.element.style.borderColor).toBe("var(--control-border-strong)");
  });
});
