/**
 * The Project Tracking view's header tile.
 *
 * This control is intentionally NOT generic: it encodes the exact three-band layout that only the
 * Project Tracking board wants, so it lives beside the view rather than under
 * `common/view-common/control`. It composes generic controls it is handed (the Tech Lead picker and
 * the sprint picker) plus the shared ETA badge, inside the shared header card and top band every
 * tree board uses; it never reaches for ADO data itself.
 *
 * Layout (a single subtle-filled tile so it reads as a card):
 *
 *   Folder / Folder / …                                     Saving N changes…  ⇅
 *   Title            Sprint Picker  + −         Done  Assigned To  Area  ⟳
 *   TechLead  ETA
 *
 * The sprint picker is the first control, followed by the `+`/`−` expansion buttons; the view opens
 * parents before notes and closes row details before parents. The narrowing filters and refresh sit
 * at the right edge, with refresh last because it acts on the whole board. The
 * ordering indicator is deliberately parked in the top-right corner, away from those controls: it is
 * a quiet "this is how the items are sorted" readout that only occasionally gets clicked, and the
 * write-queue status shares that corner with it.
 */

import type { BreadcrumbSegment } from "../../../../common/view-common/control/Breadcrumbs/Breadcrumbs";
import {
  renderHeaderButton,
  renderRefreshButton,
  type RefreshButtonHandle,
} from "../../../../common/view-common/control/HeaderButtons/HeaderButtons";
import {
  renderViewHeaderCard,
  renderViewHeaderTopBand,
} from "../../../../common/view-common/control/ViewHeader/ViewHeader";

export type { RefreshButtonHandle } from "../../../../common/view-common/control/HeaderButtons/HeaderButtons";

/** Everything the header tile needs to render, injected so the control never fetches ADO data. */
export interface ProjectTrackingHeaderOptions {
  /**
   * The query's parent-folder trail, ordered outermost → nearest folder. Each segment is a link;
   * an empty array hides the breadcrumb row entirely.
   */
  breadcrumbs: BreadcrumbSegment[];
  /**
   * The board's item-ordering indicator/picker, pinned to the tile's top-right corner. Built by the
   * view so the ordering policy stays owned by whoever renders the items.
   */
  orderingPicker: HTMLElement;
  /** The project (root item) title. */
  title: string;
  /** Hex color for the title (the root type's color), or null to keep the themed default. */
  titleColor: string | null;
  /**
   * Called when the title is right-clicked, so the view can offer the root item the same menu its
   * rows offer. The header stays menu-agnostic: it reports the gesture, the view decides what opens.
   * Omitted leaves the browser's own menu alone.
   */
  onTitleContextMenu?: (event: MouseEvent) => void;
  /**
   * The Tech Lead control (the root's "TechLead:" label + Assigned To picker), built by the view so
   * this control stays free of the user directory. Null when view services are unavailable.
   */
  techLead: HTMLElement | null;
  /**
   * The root item's ETA badge, pre-built by the view so ETA read/write wiring lives in one place;
   * the header only lays it out. Null when view services are unavailable.
   */
  eta: HTMLElement | null;
  /** The sprint picker control element, pinned to the right of the controls band. */
  sprintPicker: HTMLElement;
  /** The completed-items filter control, immediately before the multi-select narrowing controls. */
  resolvedFilter: HTMLElement;
  /** The compact area-path filter, grouped with the other narrowing controls. */
  areaPathFilter: HTMLElement;
  /** The compact Assigned To filter, grouped with the other narrowing controls. */
  assignedToFilter: HTMLElement;
  /** The Tags filter, the last narrowing control before refresh. */
  tagFilter: HTMLElement;
  /**
   * The write-queue status indicator, mounted in the tile's top-right corner beside the ordering
   * indicator so it reports in-flight saves without disturbing the title band. Null/omitted simply
   * leaves the corner to the ordering indicator.
   */
  writeQueueStatus?: HTMLElement | null;
  /** The built extension version, shown quietly at the bottom-right of the header tile. */
  extensionVersion?: string;
}

/**
 * The refresh button plus the two states the view drives it through.
 *
 * A re-read is neither instant nor guaranteed, so the glyph alone would leave the reader unable to
 * tell "still fetching" from "nothing happened" from "it failed and you are looking at stale data".
 * The states are exposed as commands rather than inferred by the control, because only the view
 * knows when the fetch settled.
 */
/** The mounted header plus the board-wide controls the view still needs to wire to the tree. */
export interface ProjectTrackingHeaderHandle {
  /** The header tile to mount at the top of the board. */
  element: HTMLElement;
  /**
   * Re-labels the project title in place.
   *
   * The root item is summarized here rather than rendered as a row, so a repaint of the TREE cannot
   * reach it — without this, renaming the root would leave the board's own heading showing the name
   * nobody uses any more.
   */
  setTitle(title: string): void;
  /** The expand ("+") button; the view wires its staged parent-then-notes behavior. */
  expandAllButton: HTMLButtonElement;
  /** The collapse ("−") button; the view wires its staged details-then-parents behavior. */
  collapseAllButton: HTMLButtonElement;
  /** The refresh ("⟳") button; the view wires it to re-read the board's data from Azure DevOps. */
  refreshButton: RefreshButtonHandle;
}

/**
 * The outer box every band button occupies, in pixels (border included).
 *
 * Pinned to a square rather than left to shrink-wrap each glyph: the three buttons carry glyphs of
 * very different widths, and letting the text decide the box would leave them visibly mismatched.
 * The value is the height the band already had (14px text + 5.6px padding + 1px border a side), so
 * fixing the size does not move the band.
 */
/** Builds the stacked title (top) and TechLead + ETA (bottom) block that anchors the tile. */
function renderInfoColumn(
  doc: Document,
  options: ProjectTrackingHeaderOptions,
): { element: HTMLElement; title: HTMLElement } {
  const info = doc.createElement("div");
  info.className = "awesomeado-tracking__header-info";
  info.style.cssText = ["display:flex", "flex-direction:column", "gap:4px"].join(";");

  const titleEl = doc.createElement("div");
  titleEl.className = "awesomeado-tracking__title";
  titleEl.textContent = options.title;
  titleEl.style.cssText = "font-size:17px;font-weight:bold";
  if (options.titleColor) {
    titleEl.style.color = options.titleColor;
  }
  const onTitleContextMenu = options.onTitleContextMenu;
  if (onTitleContextMenu) {
    titleEl.addEventListener("contextmenu", (event) => onTitleContextMenu(event));
  }
  info.append(titleEl);

  const techLeadRow = doc.createElement("div");
  techLeadRow.className = "awesomeado-tracking__techlead-row";
  techLeadRow.style.cssText = ["display:flex", "align-items:center", "gap:16px"].join(";");
  if (options.techLead) {
    techLeadRow.append(options.techLead);
  }
  if (options.eta) {
    techLeadRow.append(options.eta);
  }
  info.append(techLeadRow);

  return { element: info, title: titleEl };
}

function renderHeaderActions(
  doc: Document,
  options: ProjectTrackingHeaderOptions,
  refresh: HTMLElement,
): HTMLElement {
  const filters = doc.createElement("div");
  filters.className = "awesomeado-tracking__header-filters";
  filters.style.cssText = [
    "display:flex",
    "align-items:center",
    "gap:8px",
    "flex-wrap:wrap",
    "justify-content:flex-end",
    "margin-left:auto",
  ].join(";");

  const narrowing = doc.createElement("div");
  narrowing.className = "awesomeado-tracking__header-narrowing";
  narrowing.style.cssText = [
    "display:flex",
    "align-items:center",
    "gap:8px",
    "flex-wrap:wrap",
    "justify-content:flex-end",
  ].join(";");
  const narrowingControls = [
    options.resolvedFilter,
    options.assignedToFilter,
    options.areaPathFilter,
    options.tagFilter,
  ];
  for (const control of narrowingControls) {
    control.style.flex = "0 0 auto";
    control.style.whiteSpace = "nowrap";
  }
  narrowing.append(...narrowingControls);

  filters.append(narrowing, refresh);
  return filters;
}

/**
 * Renders the Project Tracking header tile. The view mounts `element` and wires the returned
 * expand/collapse buttons to the tree's twisties.
 */
export function renderProjectTrackingHeader(
  doc: Document,
  options: ProjectTrackingHeaderOptions,
): ProjectTrackingHeaderHandle {
  // Pinned to the top of the scroll container so the project title, sprint picker, and
  // expand/collapse controls stay reachable while the board's items scroll under it.
  const header = renderViewHeaderCard(doc, "awesomeado-tracking__header");

  // The top band carries the folder trail on the left and, pinned to the right corner, the ordering
  // indicator with the write-queue status beside it. Its height is reserved so the status showing
  // and hiding cannot resize the sticky header.
  header.append(
    renderViewHeaderTopBand(doc, {
      classPrefix: "awesomeado-tracking",
      breadcrumbs: options.breadcrumbs,
      writeQueueStatus: options.writeQueueStatus,
      extensionVersion: options.extensionVersion,
      orderingPicker: options.orderingPicker,
    }),
  );

  // The controls band shares one row with the info column and is vertically centred against it, so
  // the +/− buttons line up with the middle of the two-line title/tech-lead block.
  const mainRow = doc.createElement("div");
  mainRow.className = "awesomeado-tracking__header-main";
  mainRow.style.cssText =
    "display:flex;align-items:center;column-gap:32px;row-gap:8px;flex-wrap:wrap";

  const info = renderInfoColumn(doc, options);
  mainRow.append(info.element);

  const expandAllButton = renderHeaderButton(doc, "awesomeado-tracking__expand-all", "\uFF0B");
  const collapseAllButton = renderHeaderButton(doc, "awesomeado-tracking__collapse-all", "\uFF0D");
  const refreshButton = renderRefreshButton(doc, "awesomeado-tracking__refresh");
  const bandButtons = doc.createElement("div");
  bandButtons.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap";
  bandButtons.append(options.sprintPicker, expandAllButton, collapseAllButton);
  mainRow.append(bandButtons);

  // Refresh is the final action on the right: the filters immediately before it describe the scope
  // the reader is refreshing, while the sprint picker remains the first control on the left.
  mainRow.append(renderHeaderActions(doc, options, refreshButton.element));

  header.append(mainRow);

  return {
    element: header,
    setTitle: (title) => {
      info.title.textContent = title;
    },
    expandAllButton,
    collapseAllButton,
    refreshButton,
  };
}
