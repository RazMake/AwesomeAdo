# Active Context

This file is the compact task-entry handoff. Detailed as-built behavior lives in `progress.md`,
architecture and ownership rules live in `systemPatterns.md`, fixed rationale lives in
`decisions.md`, and live-debugging findings live in `debuggingNotes.md`. Search those indexed files
for the feature being changed instead of loading them wholesale.

## Current state

AwesomeADO is feature-complete for its current scope:

- Per-query enhanced-view bindings sync through browser storage and support Sprint, Project Tracking,
  All Projects Catalog, Consumers, and the original ADO view.
- Consumers View (ADR-081) hides a tree query's grouping root and lists consumers with their feature
  requests. Binding `requestAreaPaths` ("Request area paths"; legacy `consumerAreaPaths` read as a
  fallback while the new key is absent) keeps REQUESTS in each configured area branch and its
  descendants, and the URL-synced header Area filter narrows requests by exact full path; consumers
  are never area filtered and consumer-card request counts show the filtered count only when it is
  nonzero. The Consumer
  (`consumer` param) and Tags (shared `content/views/tag-selection`, judged on the consumer's OWN
  tags) filters narrow CONSUMERS in both modes. Add new request refuses a blank Markdown description
  in place with the actionable requirement instead of attempting a write and pointing to
  Diagnostics. A non-persisted, pick-one **By state** filter
  (CheckboxFilter `singleSelect` + `clearOnTriggerWhenActive`) is rendered and applied ONLY in
  consumers mode: **Waiting for answers** keeps consumers with an active
  aggregated question, **With untriaged requests** keeps those with a visible request mapped to
  New, and **With committed requests** keeps those with one mapped to Accepted. In requests mode
  only, a separate session-only **By state** filter (`RequestStateFilter`, CheckboxFilter
  `combining` + `exclusiveValues`) keeps requests in any ticked fixed request state and drops those
  marked NOT; it never touches consumer cards or counts (`listsRequest`), is logged as
  `requestStates=` in the board line, and is not URL-synced. Raw ADO request
  states are mapped per binding to fixed New (gray), Needs Clarification (yellow), Accepted (blue),
  Rejected (red), and Done (green) controls through one `requestStateMapping` `state-mapping`
  property, edited in the binding form with the Azure DevOps tab's table (one fixed User Story row —
  `stateRowTypes`, not user-configurable — column per status, ordered chips; the first chip is
  written); a request of another type uses that row, an empty cell writes the same-name state, and
  the property travels through team-shared
  configuration. Every matching story is
  excluded with its tasks from request rows, counts, ordering, drag, and creation defaults, while
  Tasks outside Closed, Resolved, and Removed across all matching stories are aggregated into the
  card's yellow **Open questions: N** badge; cards with no open questions omit the badge. Test Case
  / Shared Steps links and story titles are ignored. Consumer right-click menus add existing or new
  custom tags and clear current tags through the shared guarded tag-command path. Suggestions
  include all loaded consumers, even filtered-out ones, but not tags found only on the parent Epic
  or requests. They are deduplicated ignoring casing with the existing spelling retained; request
  menus do not offer consumer tagging.
  Header `−` closes open descriptions, then discussions, then the deepest open tree level;
  `+` opens one tree level (`treeExpansion.ts`). Consumer rows omit
  Status editing while request rows retain it; the request status always offers every state and
  routes a change ADO forbids directly through intermediary states from the type's transition map
  (`item-status/changeItemState`). Open question rows carry the same badge over a separate
  `questionStateMapping` Task table (Open/In Progress/Answered/Removed, generic `fixedStatuses.ts`);
  mapped Answered/Removed questions are no longer open. Ordering offers only Drag-and-drop order (importance)
  and By ETA. Only the requests list drags (flat, every request ranked against all listed requests,
  persisted under its own consumer with Project Tracking's backlog rank); cards never drag. Its header represents the hidden root
  with that item's title and theme-aware ADO type color. Every displayed item has the shared
  type-colored description control and lazy Discussion panel; right-click **View all notes** opens
  the complete discussion with the shared note editor.
  Each consumer is one grid-laid card row (`__row.is-consumer.__card`: request-count column, then
  the title line over the description-parsed identity and Contacts list, so the `?` and the details
  share a left edge); consumers start closed and the count pill opens/closes their requests; its
  description and Discussion panels open below the card. The board OPENS on the requests list
  (policy-ordered, consumer pill unless the Consumer filter has picks, "Needed by" ETA badge via
  shared `item-eta/renderRowEtaBadge`); the **View consumers / View requests** button (plain
  header text button, always communication-blue, darker in consumers mode, no tooltip; in
  ViewHeader `outlineControls` beside `+`/`−`) shows the cards and is remembered per query in the
  personal synced setting `consumersShowConsumersQueryIds` (not team-shared). Contacts are assignee
  pills led by a red remove ×, with the role as the tag, editable in place and written back into the
  description; contact pills share a row and wrap when space runs out. Creating a consumer also
  creates its standard Pending Questions User Story as a `PendingQuestions`-tagged hierarchy child,
  using the consumer's Area and the `O365 Core` iteration. A partial second-create failure is shown
  in the form and locks Add so retrying cannot duplicate the consumer. The description reader is deliberately loose (`descriptionText` / `descriptionSections`
  / `contactEntries`); only `own-line` contacts in Markdown are editable, and rich text shows a
  "has to be Markdown to be editable" tooltip. Scenario and details are parsed only.
  Tree boards share `renderViewHeader`, TreeRow, item-status, board-lifecycle
  (loader/write-status/write-queue), retained area filter, and `persistTreeMove`. Consumer cards
  show the consumer's own tags as pills after the title. **Add new consumer** (title
  menu, and the header **Add Consumer** button beside Show consumers, enabled only in consumers
  mode) and **Add new request** (consumer menu) open `consumers/creation` forms on the shared
  `control/FormLayout` (guidance as in-field ghost text + tooltip); a consumer's description is written in the profile reader's template shape
  (ClientId must be a unique GUID), and a request's needed-by date rides the single create patch
  (`createWorkItem` `extraFields`). **Add new question** (consumer menu, right below Add new
  request) files a Task under the highest-id `PendingQuestions` story in that story's
  area/iteration; request and question forms share `creation/TitledDescriptionForm`. The **Open
  questions** pill toggles the active Task list aggregated from every Pending Questions story and
  participates as the second tree level in the header `+` / `−` controls.
  Authenticated browser validation of the Consumers View remains pending.
- The content runtime is SPA-aware, route-gates heavy work, lazy-loads large view renderers, and uses
  background-to-MAIN-world bridges for credentialed Azure DevOps operations.
- Shared view controls, normalized ADO models, ordering, settings, bindings, navigation, logging, and
  browser adapters live under their owning `src/common/**` components.
- Shared work-item type display colors preserve ADO hues on light schemes and lift them toward the
  active foreground on dark schemes across every enhanced view.
- Every enhanced-view header wraps complete controls at narrow widths while keeping button and
  filter labels intact.
- Project Tracking assignee pills use primary text through the shared control's
  `--assigned-to-text-color` override; Unassigned and other views retain secondary text.
- Project Tracking keeps sprint selection enabled with filtering off and outlines matching sprint
  pills without narrowing the tree; SprintPicker disables selection only when no options exist.
- Enhanced views use injected services and one serialized work-item write queue. Every item-changing
  operation must leave the model's `System.Rev` current; see `systemPatterns.md` and ADR-030.
- Every MAIN-world ADO read is `cache: "no-store"`, and Ctrl+click Refresh in every view discards all
  page-lifetime memos and re-reads (Runtime Principles §3 in `systemPatterns.md`).
- Editable assignee chips in every enhanced view expose a leading clear-assignment ×, hidden while
  unassigned. Tag editors always offer the neutral `??` pill to clear the current tag.
- Create commands are level-named by one function (`newChildOfferFor`) in Project Tracking and the
  All Projects Catalog: the root offers **Add deliverable** (Project `rootKind`) or **Add project**
  (Objective); the work level — the last non-Primary-work planning type in config order — offers
  **New work identified**; planning types between offer **Add deliverable**. The inline box they
  open is named by the command's noun (`newChildItemName` → `NewItemRow.itemName`: "Add
  deliverable" / "Add project" / "Add work"), never the ADO type; the type stays on the icon and
  summary. The catalog title's **Add new project** row uses "project" the same way. Newly created
  Primary work uses the sprint selected in the current view, falling back to the team's current
  sprint when the view has no selection; planning items continue to inherit the parent's iteration.
- Project Tracking verifies accepted backlog reorders against the requested sibling interval and
  directly corrects mixed-type or unranked levels when ADO's team endpoint did not place the item.
- Project Tracking accepts center-row drops into configured parents, even empty or collapsed ones,
  appending after their full child list and converting to the default child type in the same guarded
  parent-link write. Edge drops still reorder; hierarchy changes remain one-level and demotion leaf-only.
- Project Tracking renders a branch twisty only when at least one child row survives the active
  filters, so expanding a row never reveals an empty child container.
- Project Tracking's header **Tags** filter is the All Projects Catalog's shared tag condition
  (`tag-selection`, URL `tags`/`notTags`/`tagMatch`). A row title prefixed `(text)` / `[text]`
  shows without the prefix, wears a bright `text` pill last among its inline pills, and filters as
  the emphasized tag `[text]` (`project-tracking/title-tags`). Authenticated browser validation
  pending.
- Project Tracking prunes abandoned work at load through the state mapping
  (`pruneAbandonedWorkItems`: mapped to the last board column), so `Cut` hides like `Removed`;
  the generated project-query WIQL still pre-excludes the literal ADO `Removed` and `Cut` states.
- Project Tracking's session-scoped three-state `{fourth state} items` segmented filter
  (`SegmentedControl`: **Recent**, **Only**, **Hide**) shows active + recent completed items in
  Recent, narrows to every item mapped to the configured completed column (ignoring the resolved-age
  window) in Only, or hides all completed items in Hide, while preserving planning ancestors and
  composing with every other active filter. Authenticated browser validation of the new segmented
  control remains pending.
- Sprint View clears Lane, Project, person, marker, and activity filters from one pills-row command;
  right-clicking its Unassigned person pill instead excludes unassigned work and draws a
  bottom-left-to-top-right diagonal in the selected outline color. Its per-query
  `projectFilterDepth` binding defaults to `projects` (the planning chain through an explicitly
  marked Project type, or otherwise the parent level above deliverables); `deliverables` also offers
  a marked Project type's direct non-Primary children, or, with no marked Project, the closest
  non-Primary parents above Primary work. Primary work and implementation details remain excluded.
- Sprint View synchronizes its horizontally scrolled card grids without transformed ancestors, so
  card popups that escape a clipped lane remain correctly anchored to the viewport.
- Sprint View's past-sprint **Move (non DONE) items to** confirmation narrows the move by ticked
  board columns (Done shown, never selectable, and re-enforced at run time) and ticked assignees,
  all ticked by default, with cross-filtered live counts (ADR-062 amendment). Authenticated browser
  validation pending.
- Sprint parent cards show a Sub-items completed/total badge for primary descendants in the selected
  sprint, indexed from roster-eligible items before interactive filters. The popup labels hidden
  cards and scrolls to visible ones with an immediate theme-colored outline held for 2.4 seconds,
  then faded for 0.6 seconds; compact Done cards retain it.
  Shared child badges now expose
  completed/total tooltips. Authenticated visual validation of the new badge remains pending.
- Options manages appearance, Azure DevOps configuration, query bindings, file transfer, team
  configuration sharing, shared queries, and device-local diagnostics.
- Configuration Sharing has an Advanced query picker backed by the ordinary shared
  `settings.configurationQueryId` field. Selecting another candidate disconnects, reconnects, and
  pulls through the synced source; open query/options pages follow source changes and discard stale
  pulls. Full file export/import remains; connection-only export UI is removed.
  Advanced uses a five-column table capped at ten visible rows, defaults to the connected item even
  when absent from results, orders rows by newest modification first, and separates modification
  date/time from the last editor. The connected row has a highlighted Active marker and bold name;
  muted Not active markers switch the source. A full-width busy row replaces candidate rows while the
  configuration query is loading, including the initial wait for Azure DevOps reachability after
  the saved query setting arrives.
- Catalog Favorites traverses every tag-filtered hierarchy level in display order, including
  collapsed branches, skips unlinked items, and appends the exact current catalog URL. Linked rows
  offer Clear project query; the removal service deletes before unlinking and retains links on
  deletion failure. Clear-query progress/errors remain visible; hyperlink matching ignores trailing
  slashes and casing while the unlink guard uses the exact stored URL.
- All Projects Catalog header `+` opens the shallowest not-fully-open tree level and `−` closes
  the deepest open level, one per press, within the tag-filtered tree. Other levels and filtered-out
  branches retain their state. Catalog and Consumers share the pure
  `common/view-common/treeExpansion` step helper; Catalog still builds child DOM lazily.
- All Projects Catalog syncs filtered project query links and a final filtered-catalog link into a
  personal Favorites destination below the browser bar. The binding editor warns that sync replaces
  the folder's favorites, never stores the bar root or malformed paths, and stays disabled (a saved
  folder read-only) until its **Allow Favorites access** button obtains the optional `bookmarks`
  permission, then autocompletes folders;
  `settings.queryFavoritesPaths` follows native browser sync and full file export/import,
  never ADO publishing, pulls, or shared-query overlays. Sync replaces only the folder's direct links
  and never touches subfolders. The title command is always shown, disabled with the worker status
  refusal (or checking/queries-unknown) as its tooltip. The post-sync popup lists removed favorites
  for selective restore from a worker-held `chrome.storage.session` record (popup-only undo,
  ADR-082). Authenticated validation of the permission prompt and restore flow is pending.
- Every item right-click menu (Sprint, Project Tracking, Catalog, Consumers) offers **Update parent**
  (`item-commands/UpdateParentCommand.ts`): clipboard-prefilled id/URL box, 400 ms debounced lookup
  through a flat WIQL `loadTree`, Set enabled only once resolved; the re-parent rides the shared
  queue's `enqueueReorder` (`currentParentId: 0` forces the link patch, ranked last), so it needs a
  configured team, then the view re-reads its query. Authenticated browser validation pending.
- Every work item right-click menu offers **Start collecting work items** / **End collection**
  (`common/item-collection`), starting with the right-clicked item; while active, Ctrl+click toggles items through a synthetic
  `contextmenu` probe. The body-mounted counter (`content/item-collector`) opens the collected-items
  list on left-click, opens copy/end commands on right-click, and can be dragged; its relative
  viewport position is a personal synced setting. The collection itself is mirrored through the
  synced `itemCollection` key (`ItemCollectionSync`), so it continues across tabs, reloads and
  devices; ending it anywhere ends it everywhere. Authenticated browser validation pending.
- Every multi-line Markdown editor (descriptions, notes, marker reasons, new work item form) takes
  pasted images through the shared `TextEditor`/`MarkdownField` `images` option: uploaded as ADO
  attachments via the worker bridge and embedded as `![name](url)`; Save/Create waits on
  `uploadingImages()`. `EnhancedViewServices.attachmentUploader` is required. An abandoned edit
  (Cancel/Esc, or the field leaving the DOM with no save in flight) best-effort DELETEs its uploads
  (`7.2-preview.4`); a save resolving true keeps them; only failed clean-ups are logged.
  Authenticated browser validation (including DELETE permissions) pending.
- Typing `` ` `` `'` `"` `*` `_` `(` `[` over a selection wraps it (shared
  `TextEditor/selectionWrapping.ts`): always on in multi-line Markdown fields, opt-in
  `wrapSelection` for one-line titles (`renderTextEditor` / `renderFormTextField`); tag boxes and
  other inputs do not opt in. Every description editor already passes `mentions`.
- User-visible decisions and failures are source-tagged in the bounded diagnostics log; every caught
  runtime exception is logged with its original value.
- Every background MAIN-world injection goes through `executeInPage`, which first checks the tab's
  ADO sign-in (`common/ado-session`), renews an expired session silently in an inactive tab, or
  makes the content script show the **Sign in** banner (`content/session-banner`); see ADR-083.
  Authenticated browser validation pending.
- The complete quality gate remains coverage ≥ 85%, zero lint warnings, formatting, typecheck,
  duplication, script tests, and workflow validation.

## Development workflow

- Read `README.md`, `projectbrief.md`, and this file at task start. Then search only the relevant
  sections of the other memory files.
- Use focused checks while implementation or user feedback is active. Apply worker memory/changelog
  deltas once, then run one final `pnpm verify` for the stable repository state.
- Pure Vitest suites run under Node and DOM suites under jsdom. Static gate stages run concurrently;
  Prettier, ESLint, and TypeScript use ignored local caches.
- `pre-push` runs `pnpm verify:reuse`, which accepts a prior result only for identical repository
  contents and the same Node/pnpm runtime. CI always runs a fresh gate. See ADR-080.
- For repeated browser UI work, keep build watch and the existing CDP browser alive and reload in
  place. Compact or start a fresh chat with a concise handoff after a long feedback loop.

## Architecture anchors

- Composition roots: `src/background/index.ts`, `src/content/index.ts`, `src/options/index.ts`.
- Runtime browser APIs: `src/common/browser/**` only.
- Shared ADO data and REST contracts: `src/common/ado/**`.
- Shared themed DOM controls: `src/common/view-common/control/**`; no other DOM belongs in common.
- Concrete enhanced views: `src/content/views/**`; options may import only `views/viewCatalog`.
- Synced configuration: `src/common/settings/**`, `src/common/bindings/**`, and
  `src/common/settings-transfer/**`.
- Source-tagged diagnostics: `src/common/logging/**`.

## Pending developer-owned work

- Authenticated browser validation in Edge and Chrome for Testing.
- Initial marketplace listings and remaining promotional images.
- Repository release-trust configuration and store credentials for the first official release.
