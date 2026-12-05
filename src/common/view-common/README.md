# `common/view-common`

The **contracts and pure state helpers** that define what an enhanced view is. These have no DOM,
`chrome.*`, or renderer dependencies, so both the options page and the content surface can use them
(Dependency Inversion) without either bundle pulling in the other's code.

The **one exception** is [`control/`](#control--the-shared-view-controls): the shared, theme-aware
view controls that render DOM. They are the sole DOM-bearing code allowed under `view-common`;
everything else here stays a pure contract.

The concrete views (the catalog, the renderer registry, and each view's config + renderer) live
under [`src/content/views`](../../content/views/README.md).

Shared concrete theme definitions live under [`themes/`](./themes/README.md). Both options and the
enhanced-view host consume that registry, so their palettes cannot drift.

## The two halves of a view

A view is deliberately split into two contracts so the options page never bundles renderer DOM:

| Half              | Contract       | What it is                                                                |
| ----------------- | -------------- | ------------------------------------------------------------------------- |
| **Configuration** | `ViewType`     | The properties a view needs, shown on the options binding form.           |
| **Renderer**      | `EnhancedView` | The DOM the view paints once a bound query resolves to it (content only). |

## Public API

### `ViewType.ts` — the configuration contract

- `ViewType` — a view's id, label, and the `ViewTypeProperty[]` a binding must satisfy.
- `ViewTypeProperty`, `ViewTypePropertyKind`, `ViewTypeOption` — the per-property shape (text /
  number / select / autocomplete / area-path-list / state-mapping, defaults, bounds, hint). A
  `state-mapping` property lists its fixed status columns in `stateColumns` and its fixed work item
  type rows in `stateRowTypes`.
- `ViewTypeSuggestionSource` — the Azure DevOps vocabulary an `autocomplete` property offers
  (`area-paths`, `iteration-paths`, `query-folders`); the form resolves the values.
- `ViewTypeDerivedSource` / `ViewTypeDerivedValues` — what a property may be pre-filled from off the
  bound query (`query-tag`, `query-folder`) and the answers the form seeds from. A seed only: a
  value the user already stored is never replaced.
- `viewTypePropertyKind(property)` — the property's kind, defaulting to `"text"`.
- `resolveViewTypePropertyValue(property, stored)` — the effective value for a property given what a
  binding stored (applies the default when nothing was stored, clamps numbers, drops orphaned
  select values).

Both the options binding form and settings import/export depend only on this contract, never on a
renderer.

### `StateMapping.ts` — the `state-mapping` value

- `StateMappingRow` — one work item type and, per status column id, its ADO states in priority
  order (the first is the state written back).
- `parseStateMapping(raw)` — reads the stored JSON value; anything malformed reads as no rows, a
  repeated type keeps its first row, and a state repeated within a row keeps its first column.
- `serializeStateMapping(rows)` — the stored value; empty cells and rows mapping nothing are
  dropped, and nothing left stores `""`.
- `describeStateMapping(raw, columns)` — a one-line read-only summary for the options form.

### `treeExpansion.ts` — one-level outline state

- `ExpandableLevels` groups expandable row ids by hierarchy depth, shallowest first. Callers omit
  rows hidden by filters and rows without visible children.
- `stepTreeExpansion(expandedIds, levels, expanded)` updates the supplied set at one depth:
  shallowest not fully open for expansion, deepest still open for collapse. Other depths and ids
  outside `levels` are untouched. It returns the zero-based depth changed, or `null` at a boundary.

### `EnhancedView.ts` — the renderer contract

- `EnhancedView` — `{ id, render(context), dispose?(root) }`; `id` matches the owning `ViewType.id`.
  A renderer that registers its root with document-scoped listeners implements `dispose`; the
  content surface calls it before replacing or restoring that root.
- `EnhancedViewContext` — `{ doc, queryId, properties, services? }`, everything a view needs to render,
  injected so a renderer never reaches for a global. `services` is optional: present for data-driven
  views (carrying the tree/query-definition loaders, user directory, type catalog, sprint window/team roster loaders,
  clock, logger), absent for placeholder views.
- `EnhancedViewServices` — the cross-view data/service singletons injected at the composition root:
  `loadTree`, `loadQueryDefinition`, `featureCrew`, `writeField`, `reorderItem`, `createWorkItem`,
  `projectQueries`, `queryBindings`, `currentTeam`, `userDirectory`, `mentionDirectory`, `getTypes`,
  `getBoardColumns`, `markerTags`, `loadSprintWindow`, `loadTeamMembers`, `currentUser`, `now`,
  `logger`, `openDiagnosticsLog`. `writeField` persists
  a single work item
  field change (e.g.
  `System.State` or a type's ETA date field) back to Azure DevOps, using the item's last-known rev as
  an optimistic-concurrency guard; a `null` value clears the field.
  `createWorkItem` creates one, which is deliberately not a `writeField` call: every other write here
  changes an item that already exists and is guarded by that item's revision, while creation has
  neither.
  `currentUser` (optional) reads the identity Azure DevOps considers signed in, so a surface that
  asks "who is doing this?" can open on the reader instead of an empty field.
  `projectQueries` is the lifecycle of a project's own saved tracking query — which projects already
  have one, creating and linking one, and unlinking plus deleting it again.
  `queryBindings` records or removes the AwesomeADO binding for ONE query, narrowed to `bind`/`unbind`
  so a view can never reach `replaceAll`; a view uses it only for a query it created or deleted itself.
  `reorderItem` persists a drag-reorder: it moves an item to a new position among its siblings and,
  when it changed, under a new parent. It is kept separate from `writeField` because it is not a field
  patch — it moves the item's hierarchy **link** and re-ranks it through a team-scoped backlog
  endpoint, which owns the rank arithmetic (so the caller names the neighbours the item lands
  between, never a rank).
  `currentTeam` is the configured team's id, or `null` when none is set; backlog rank is per-team in
  Azure DevOps, so a view must refuse to reorder rather than guess a team — a move ranked against the
  wrong team's backlog silently reorders someone else's board.
  `loadSprintWindow` is the single shared entry point every sprint-filtering view uses to populate its
  sprint picker: it resolves the configured team's iterations around the current one, each labelled by
  its offset, plus the name to select by default.
  `loadQueryDefinition(queryId)` reads a saved query's original WIQL so Sprint View can derive each
  selected-sprint execution without accumulating offsets. `loadTeamMembers()` reads the configured
  team's complete paged roster.
  `getBoardColumns` returns the team's global board columns in order so a status's color can be keyed
  off its board-column position (identical for every work-item type).
  `markerTags` returns the team's own Azure DevOps tag and comment token for each recognized condition
  (blocked, blocked by another team, interrupt); the vocabulary is the team's, so a view that
  hard-coded it would ignore the tag its users actually apply.
  `openDiagnosticsLog` opens the extension's Diagnostics log filtered to errors, so a view can hand
  the user the recorded cause behind a failure it can only summarize on screen (the board's
  "Couldn't save…" chip); a view cannot open an extension page itself, so the round-trip is injected.

Only the content surface implements and resolves `EnhancedView`s (see
[`src/content/views`](../../content/views/README.md)).

## `control/` — the shared view controls

Reusable building blocks a view assembles its DOM from, one folder per control. This is the **sole**
DOM-bearing area of `view-common`: unlike the pure contracts above, these controls create elements
and are theme-aware via ADO CSS custom properties (with hard-coded fallbacks). They stay here so any
view — regardless of which bundle renders it — reuses the same consistent parts.

| Control            | Folder                                                             | What it renders                                                                                   |
| ------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `ActivityFilter`   | [`control/ActivityFilter`](./control/ActivityFilter/README.md)     | Shared recent-activity pills, predicates, and discussion-date cache.                              |
| `AreaPathFilter`   | [`control/AreaPathFilter`](./control/AreaPathFilter/README.md)     | A compact full-path multi-select with shortest unique labels and configurable noun.               |
| `AssignedTo`       | [`control/AssignedTo`](./control/AssignedTo/README.md)             | The assignee's name as clickable text that opens a people picker popup.                           |
| `Breadcrumbs`      | [`control/Breadcrumbs`](./control/Breadcrumbs/README.md)           | A trail of clickable segments separated by a glyph (a "you are here").                            |
| `CheckboxFilter`   | [`control/CheckboxFilter`](./control/CheckboxFilter/README.md)     | A compact multi-select of checkboxes, with an optional quick-search for long lists.               |
| `ConfirmPanel`     | [`control/ConfirmPanel`](./control/ConfirmPanel/README.md)         | The one confirmation surface: what a command will do, and the answers it accepts.                 |
| `DateLabel`        | [`control/DateLabel`](./control/DateLabel/README.md)               | A `MM/DD/YYYY` PST date label with a full-timestamp hover tooltip.                                |
| `EmptyState`       | [`control/EmptyState`](./control/EmptyState/README.md)             | The "every item is filtered out" panel a view shows in place of its list.                         |
| `EtaBadge`         | [`control/EtaBadge`](./control/EtaBadge/README.md)                 | An ETA date badge with severity color, a countdown tooltip, and an optional editable date picker. |
| `FormLayout`       | [`control/FormLayout`](./control/FormLayout/README.md)             | Creation-form rows with visible help, text boxes, Add/Cancel, failure line, and a red remove ×.   |
| `ItemTypeIcon`     | [`control/ItemTypeIcon`](./control/ItemTypeIcon/README.md)         | The ADO work item type icon, sized to the title it precedes, colored/drained and loud/receded.    |
| `MarkdownText`     | [`control/MarkdownText`](./control/MarkdownText/README.md)         | Author-written content (descriptions, notes) rendered as safe DOM, with images and @-mentions.    |
| `MarkerPill`       | [`control/MarkerPill`](./control/MarkerPill/README.md)             | A fixed-color pill for a recognized condition (blocked, blocked by another team, interrupt).      |
| `NewItemRow`       | [`control/NewItemRow`](./control/NewItemRow/README.md)             | The inline "add an item" row: a type icon, a title box, and what is decided for the reader.       |
| `OrderingPicker`   | [`control/OrderingPicker`](./control/OrderingPicker/README.md)     | A discrete sort glyph naming the ordering policy in force, with a menu to change it.              |
| `PriorityBadge`    | [`control/PriorityBadge`](./control/PriorityBadge/README.md)       | A P0-P4 chip emphasizing P0-P2 and muting later priorities, with a matching selection popup.      |
| `SegmentedControl` | [`control/SegmentedControl`](./control/SegmentedControl/README.md) | A compact header segmented control with quiet default and communication-lit emphasized options.   |
| `TagPill`          | [`control/TagPill`](./control/TagPill/README.md)                   | A colored Feature Crew tag pill (a neutral "??" pill when untagged).                              |
| `ToggleButton`     | [`control/ToggleButton`](./control/ToggleButton/README.md)         | A header on/off switch that stays pressed and fills with the communication color while on.        |
| `TreeRow`          | [`control/TreeRow`](./control/TreeRow/README.md)                   | One outline-board row's twisty, type icon, title, line, wrapper, and indented branch.             |
| `ViewHeader`       | [`control/ViewHeader`](./control/ViewHeader/README.md)             | The sticky board header: folder trail, status corner, title, outline buttons, filters, Refresh.   |
| `WriteQueueStatus` | [`control/WriteQueueStatus`](./control/WriteQueueStatus/README.md) | A "Saving N change(s)…" spinner shown only while writes are in flight.                            |
| `ViewScaffold`     | [`control/ViewScaffold`](./control/ViewScaffold/README.md)         | The centered placeholder shell every view starts from, and the surface boards draw on.            |

See each control's own `README.md` for its API.
