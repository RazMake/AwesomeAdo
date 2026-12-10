# `content/views/project-tracking/header`

The **Project Tracking header tile** — the view-specific card shown above the tree board. It is not
a generic control (it hard-codes the board's exact layout), so it lives beside the view rather than
under [`common/view-common/control`](../../../../common/view-common/control).

## Public API

`ProjectTrackingHeader.ts` → `renderProjectTrackingHeader(doc, options): ProjectTrackingHeaderHandle`

Renders a single subtle-filled tile with these bands:

1. **Breadcrumbs + ordering** — the query's parent-folder trail (`options.breadcrumbs`, ordered
   outermost → nearest), rendered with the shared
   [`renderBreadcrumbs`](../../../../common/view-common/control/Breadcrumbs/README.md) using a
   forward-slash separator to match ADO's path style. The trail is derived from the query metadata
   `path` returned by Azure DevOps (the query's folder ancestry, excluding the built-in root and the
   query's own name), trimmed to the **two nearest folders** (the query's parent and its parent's
   parent); an empty array hides the trail. Each segment links to that folder's contents in ADO's
   query hub (`_queries/folder/?path=…`); a segment whose folder URL cannot be resolved falls back to
   plain text. Pinned to the **right** of this band — the tile's top-right corner — is one group
   holding the write-queue status (`options.writeQueueStatus`), the version marker
   (`options.extensionVersion`) and the ordering picker (`options.orderingPicker`), in that order.
   The ordering picker is always last, so the sort glyph holds the same corner position whether or
   not the other two are there; the version marker is spaced away from it so a link to the store and
   a control that changes the board do not read as one thing. The band is rendered even when there
   are no breadcrumbs, and its height is reserved so a save starting or finishing cannot resize the
   sticky header.
2. **Title + controls** — the project title (`options.title`, colored by `options.titleColor`), then
   the sprint picker (`options.sprintPicker`) as the first control, followed by expand-all (`+`) and
   collapse-all (`−`). The narrowing filters — Done (`options.resolvedFilter`), Assigned To
   (`options.assignedToFilter`), the compact area-path filter (`options.areaPathFilter`), and Tags
   (`options.tagFilter`) — sit together at the right edge, immediately before refresh (`⟳`), which
   is the band's final action.
3. **Tech Lead + ETA** — the caller-supplied Tech Lead control (`options.techLead`) followed by the
   caller-supplied ETA badge (`options.eta`, built with the shared
   [`renderEtaBadge`](../../../../common/view-common/control/EtaBadge/README.md) so the view owns its
   read/write wiring).

The version marker shows the extension's **Major.Minor** release only and links to the store listing
(see [`VersionLabel`](../../../../common/view-common/control/VersionLabel/README.md); the build
segment is CI's run counter and names no published version).

The sprint picker and `+`/`−` buttons are vertically centered against the two-line title/tech-lead block. `+` opens all
parent rows first; when every parent is already open, its next click opens every visible item's notes.
`−` closes any open notes and descriptions first; only a click made after all row details are closed
collapses the parent rows. Refresh is separated to the far right because it discards the board's data
and re-reads it, while the controls on the left only change the current view.
At narrow widths, the bands wrap complete controls onto additional lines; labels such as the Done
segmented filter and **Assigned To** never collapse into stacked words.

### Options

| Field                | Meaning                                                                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `breadcrumbs`        | Parent-folder segments (`{ label, url? }`), outermost first, trimmed to the two nearest folders.                                  |
| `orderingPicker`     | The board's item-ordering indicator/picker, pinned to the tile's top-right corner.                                                |
| `title`              | The project (root item) title.                                                                                                    |
| `titleColor`         | Hex color for the title, or `null` for the themed default.                                                                        |
| `onTitleContextMenu` | Called when the title is right-clicked, so the view can offer the root item's own menu (omitted leaves the browser's menu alone). |
| `techLead`           | The Tech Lead control element, or `null` when view services are unavailable.                                                      |
| `eta`                | The root item's ETA badge element (pre-built by the view), or `null` when view services are unavailable.                          |
| `resolvedFilter`     | The three-state `{fourth state}` segmented filter (`Recent` / `Only` / `Hide`), immediately before Assigned To.                   |
| `areaPathFilter`     | The compact area-path multi-select, grouped with the other narrowing filters immediately before refresh.                          |
| `assignedToFilter`   | The compact Assigned To multi-select, grouped with the other narrowing filters immediately before refresh.                        |
| `tagFilter`          | The Tags filter (see [`title-tags`](../title-tags/README.md)), the last narrowing filter, immediately before refresh.             |
| `sprintPicker`       | The sprint picker element, rendered as the first control before expand and collapse.                                              |
| `writeQueueStatus`   | The write-queue status indicator, in the tile's top-right corner group (`null`/omitted omits it).                                 |
| `extensionVersion`   | Built extension version, shown in the top-right corner group just left of the ordering picker.                                    |

### Handle

`renderProjectTrackingHeader` returns `{ element, expandAllButton, collapseAllButton, refreshButton }`.
The view mounts `element`, wires the two band buttons to the tree's twisties and row details, and wires
`refreshButton.element` to its own re-read.

`refreshButton` is a `RefreshButtonHandle` — `{ element, setBusy(busy), setFailed(failed) }` — because
a re-read is neither instant nor guaranteed, and the glyph alone cannot tell "still fetching" from
"nothing happened" from "it failed and you are looking at stale data":

- **`setBusy(true)`** disables the button, dims it, and sets `aria-busy`, so a second press cannot
  start a second read.
- **`setFailed(true)`** re-tints the button and rewrites its tooltip to say the board is showing older
  data. It is reported **in place** rather than by adding a chip: the top band's height is pinned, so
  growing one on failure would shove the whole board down at the exact moment the reader is trying to
  work out what changed. The button stays enabled — the view decides what a press means in that
  state.

The caller owns both states: only it knows when the fetch settled.

The control composes the controls it is handed (Tech Lead, Done filter, area-path filter, sprint
picker, ordering picker) plus the shared ETA badge and
[`Breadcrumbs`](../../../../common/view-common/control/Breadcrumbs/README.md) controls; it never
reaches for ADO data itself.
