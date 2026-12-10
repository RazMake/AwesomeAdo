# Debugging Notes

Source-controlled, portable record of hard-won tactical knowledge about this codebase: root-cause
findings, non-obvious gotchas, live-debugging recipes, and workflow quirks. Unlike `systemPatterns.md`
(the curated architecture + rationale), this file is the running "lab notebook" — the specific bugs
we hit, why they happened, and the exact fix so nobody re-derives them.

**This is the single source of truth for these notes.** Do not keep durable repo knowledge in any
agent-tool-local memory (it does not clone or transfer between machines/agents). Record new findings
here so every agent, teammate, and clone sees them.

## Project Tracking / Sprint View showed another team's sprints

- SYMPTOM: on one machine only, Project Tracking's sprint picker listed a different team's sprints
  than Sprint View, even though Options and the shared configuration work item both showed the
  correct team. DevTools showed two `teamsettings/iterations` requests per page load (both MAIN-world
  injected fetches, i.e. both AwesomeADO's own), one for the configured team and one for a team id
  absent from every exported setting and binding.
- ROOT CAUSE: `TeamConfigSynchronizer.pull()` runs on every query-page load and every
  `sprintAreaPaths.read()`. It reads the shared configuration work item's Description via
  `fetchTeamConfigInPage.ts`'s `fetch()`, which had no `cache: "no-store"`. On a machine whose
  browser had a cached HTTP response for that work item's REST URL from before the team was last
  corrected, the pull silently re-applied the stale team (since `currentTeam` is a team-shared,
  non-personal setting) via `applyLocally`, corrupting `chrome.storage.sync` and triggering a
  second, wrong-team sprint-window render that won because it resolved last.
- FIX / RULE: any fetch reading a mutable ADO field whose staleness isn't guarded by a revision
  check (`fetchTeamConfigInPage.ts`, `fetchAdoIterationsInPage.ts`) must set `cache: "no-store"` —
  the browser's ordinary HTTP cache is not an acceptable source of truth for config pulled into
  team-shared settings.

## Enhanced view rendered a query's pre-edit results (HTTP cache, again)

- SYMPTOM: on one machine only, after a saved query was edited in ADO (its work item type clause
  changed), the enhanced view kept rendering the old item list with the old types while ADO's
  Standard View showed the new results. The extension holds no tree/query cache of its own
  (`BoardSession` keeps only UI state; the content loaders do not memoize).
- ROOT CAUSE: the same class as the team-config bug above. `fetchAdoTreeInPage` read the saved
  query with a plain `GET _apis/wit/wiql/{id}` and Sprint View / the Catalog read its definition with
  `GET queries/{id}?$expand=wiql` (`executeAdoRequestInPage`), neither with `cache: "no-store"`. The
  URL does not change when the query does, so a browser that had cached the response replayed the
  pre-edit id list; the batch hydration then faithfully rendered those old items.
- FIX / RULE (now general): EVERY MAIN-world `GET` of mutable ADO state sets `cache: "no-store"` —
  tree/WIQL reads, query definitions/folders/team members (`executeAdoRequestInPage`), metadata
  (`fetchAdoRawInPage`), the post-move rev re-read, relation reads before a re-parent/unlink,
  feature-crew candidate reads, and discussion/comment reads. Each adapter's test pins the init, so
  a new read that omits it is visible in review; add the same assertion for any new `*InPage` read.
- The rule covers POST reads too (`fetchAdoIdentitiesInPage`, `fetchAdoIdentityNamesInPage`,
  `readProjectQueryLinksInPage`, `readWorkItemRanksInPage`) and every read that seeds a rev-guarded
  write (`writeTeamConfigInPage` `loadRevision`, `writeWorkItemNoteInPage` `withCurrentRev`,
  `updateWorkItemFieldInPage` `rebase`): a cached rev there is a guaranteed HTTP 412.
- The extension's OWN page-lifetime memos are the other stale-data source: `SharedQueryConfigResolver`
  (shared-config reads, never invalidated in content before), the user/mention directories,
  `RecentNotesIndex`, and each board's `notePanelStates`. Ctrl+click Refresh in every view clears all
  of them (`discardBoardCaches` → `services.discardCachedData` → `discardPageCaches` in
  `content/index.ts`) and re-pulls team config. Add any NEW page-lifetime cache to that path. The
  browser HTTP cache itself is not purged (that would need the `browsingData` permission); no-store
  on every read makes it unnecessary.

## Team-config pull rewrote synced storage on every load (sync write quota)

- SYMPTOM: `Could not pull team configuration` with `This request exceeds the
MAX_WRITE_OPERATIONS_PER_MINUTE quota.` after a few quick reloads / Ctrl+Refreshes; every healthy
  pull also logged `Settings saved: …` + `Replaced all query bindings` + `Pulled team configuration`
  although nothing had changed.
- ROOT CAUSE: `TeamConfigSynchronizer` compared `exportCompactConfig` TEXT. `chrome.storage` returns
  objects with keys SORTED (Chromium stores them as sorted dictionaries) while the published payload
  keeps its own key order, and `normalizeBindings` preserves input order — so the strings never
  matched and each pull rewrote both synced stores (chrome.storage.sync: 120 writes/min, 1800/hour).
  Fakes in tests preserve insertion order, which is why no test caught it.
- FIX / RULE: compare configurations by canonical (recursively key-sorted) JSON
  (`sameConfiguration`); array order still counts. Never decide "changed" by comparing serialized
  text of data that has round-tripped through `chrome.storage`.
- Also seen in the same session: after a rebuild, an unreloaded extension (stale service worker +
  fresh content scripts) produced transient, unreproducible view failures; reload the extension.

## Module-level state is NOT shared with the deferred view bundles

- SYMPTOM: with a work item collection active, Ctrl+click in Project Tracking (and the other
  deferred views) opened the item's right-click menu instead of collecting the item.
- ROOT CAUSE: `scripts/build.mjs` emits Project Tracking, All Projects Catalog and Consumers as
  separate ESM bundles loaded by dynamic import, and each one inlines its own copy of every `common`
  module it imports. The collector (main content bundle) marked the synthetic `contextmenu` probe in
  `collectProbe.ts`'s module `WeakSet`. The view's `ItemContextMenu` checked a different copy of
  that `WeakSet`, missed the mark, and opened the menu. Sprint View (main bundle) was unaffected.
- FIX / RULE: anything that marks objects or coordinates across the content runtime and a deferred
  view must not rely on module-level singletons (WeakSet/Map, `instanceof` on a common class, module
  counters). Put the state on the shared object under a `Symbol.for(...)` key (the realm-wide
  registry is shared), or pass an instance through `EnhancedViewServices`. `collectProbe.ts` now
  stores its mark on the event under `Symbol.for("awesomeado.itemCollection.probe")`.

## Header buttons stacked their labels in narrow windows

- SYMPTOM: Project Tracking's **Show only Done** and **Assigned To** controls collapsed into tall,
  word-per-line buttons as the viewport narrowed; sibling view headers had the same latent failure.
- ROOT CAUSE: wrapping belonged only to some outer header rows, while action groups remained rigid
  and text-bearing controls kept the flex default that permits shrinking.
- FIX / RULE: enhanced-view header bands and action groups wrap, while shared icon buttons and
  filter triggers keep `flex: 0 0 auto` and text labels stay `nowrap`. Reflow complete controls;
  never solve header pressure by squeezing the text inside them.

## Browser Favorites validation and tool boundaries

- The Playwright unsafe-code tool does not preserve `globalThis` state between calls and cannot use
  dynamic imports. Connect each call through
  `page.context().browser().browserType().connectOverCDP('http://127.0.0.1:9222')`.
- Reloading the development extension can close its options tab; rediscover tabs afterward. ADO may
  never finish the full `load` event: use `domcontentloaded` and the enhanced view's own ready element.
  Context commands have role `menuitem`, not `button`. Viewport screenshots avoid element-stability
  waits when an element capture stalls. Restore CDP viewport overrides after responsive checks.
- Use a uniquely named temporary Favorites folder, verify it does not exist first, and remove only
  that folder afterward. Restore the tested query's personal setting without replacing other values.
- `bookmarks` is an optional permission (ADR-082). Grant it with the Options Favorites path's
  **Allow Favorites access** button before exercising folder autocomplete or the catalog command.
  `chrome.permissions.request` rejects without user activation, so any `await` before it, or a
  CDP-evaluated call without `userGesture: true`, fails even when the code is correct.
- SYMPTOM: Favorites path autocomplete silently shows nothing. ROOT CAUSE: the `bookmarks` grant is
  missing, so folder suggestions never load. Reloading the unpacked extension after `bookmarks`
  moved from required to optional dropped the earlier grant: on the options page,
  `chrome.permissions.getAll()` listed only storage, webNavigation, and scripting, and
  `chrome.bookmarks` was undefined. The first optional-permission UI asked only when a folder was
  saved and hid the retry button for an empty path, leaving no way to grant access. DIAGNOSE:
  evaluate `chrome.permissions.contains({ permissions: ["bookmarks"] })` in the options target over
  CDP. `AutocompleteInput` opens its list only on focus when options already exist, so load
  suggestions before focusing the field.
- Never force Prettier onto `store-assets/*.txt` (e.g. with `--parser markdown`): Markdown
  formatting rewrites `*` wildcards in host patterns (`https://*.visualstudio.com/*`) as `_`
  emphasis. `pnpm format` / `format:check` skip `.txt` because Prettier infers no parser for it.
- PowerShell command substitutions passed directly to the `pnpm` shim can become one space-joined
  filename argument. Explicit quoted globs work for focused Prettier/ESLint commands.

## Every Sprint View counter must agree with the cards the board paints

- SYMPTOM: on a past sprint whose work was all Done, person pills reported queue totals nobody could
  account for (60 counted vs 57 cards drawn); two people with no cards at all still showed 1.
- ROOT CAUSE: `metricsFor` counted every Primary-work item in scope, while the board draws only the
  first four configured columns. A `Removed`/`Cut` state routes to a fifth column or to none, so it
  is scoped-in but never painted. The pills' "active" also re-derived `columns[1]` membership
  independently of the board's own routing.
- FIX / RULE: `SprintBoard.visibleBoardColumn(item, type)` is the single answer to "does the board
  draw this, and where". The person pills' two counters are board-column occupancies read off it —
  grey = Queue (ordinal 0), blue = Active (ordinal 1) — not a running total. Any new Sprint View
  counter must go through it, or it will disagree with the cards.
- RELATED RULE: `filterTreeForSprintRoster` keeps an off-roster assignee's item when roster work
  hangs beneath it, so `sprintBoardCollections` narrows `filterItems` to unassigned-or-roster work.
  Otherwise the board paints cards that no pill can account for (observed: 5 on a current sprint).
  Those items remain visible as parent context on the card that needed them.
- LIVE-DEBUG RECIPE (settled this in minutes after static reading went in circles): launch the debug
  browser (`Run: Extension (Edge, no debugger)`, CDP 9222), then drive it from Node with no
  dependencies — `fetch http://127.0.0.1:9222/json/list`, pick the `_queries/query` page target,
  open its `webSocketDebuggerUrl` with the built-in `WebSocket`, and send `Runtime.evaluate`
  (`returnByValue`, `awaitPromise`). Reading `.awesomeado-sprint__person-pill` against
  `.awesomeado-sprint__item` proved the divergence; a same-origin WIQL `fetch` from the page then
  named the exact offending items. Reload after a rebuild by evaluating `chrome.runtime.reload()` on
  the extension's service-worker target — a page reload alone keeps the cached extension.

## Bulk hierarchy controls must stage by rendered depth, not one board-wide row state

- SYMPTOM: Project Tracking's `+` or `−` changed every planning and Primary-work branch at once on a
  deep configured hierarchy, so the promised staged control had only a rows step and a notes step.
- ROOT CAUSE: expandable rows retained only item id and twisty. The handler could ask only whether
  any row was open or closed, then applied that answer to every row.
- FIX / RULE: retain each rendered row's depth. Expand the shallowest still-closed depth per press;
  collapse details first, then the deepest still-open depth per press. Record every changed item id
  in `BoardSession` so repaint preserves the staged result.

## Marker comment-tag uniqueness belongs at the normalized import boundary

- SYMPTOM: the options form refused duplicate marker comment tags, but a hand-edited configuration
  file could import and save the same ambiguous values.
- ROOT CAUSE: import validated each marker entry's shape independently and never enforced the
  cross-marker invariant before stores were written.
- FIX / RULE: compare non-blank comment tags after normalization, which catches whitespace aliases
  and collisions with defaults filled for omitted marker entries. A collision blocks the whole
  import before settings, bindings, or the connection source is written and names the values the
  user must change.

## Empty planning rows must not bypass filters for fields they own

- SYMPTOM: Project Tracking's Assigned To filter always left the first childless Feature visible,
  even when neither it nor anything beneath it was assigned to the selected person.
- ROOT CAUSE: `workItemIdsVisibleUnderPrimaryFilter` auto-included childless planning items without
  invoking the view's filter callback. That protected empty milestones from the sprint filter, but
  also bypassed every other active filter.
- FIX / RULE: report childless planning items as the distinct `empty-planning` filter subject. A view
  can then define the exception explicitly; Project Tracking applies every filter except sprint.

## Team configuration can safely rebase over an unrelated revision, never a changed Description

- SYMPTOM: Publish reported `HTTP 412` even though nobody else had published team configuration.
- ROOT CAUSE: the connected work item can gain a revision between the publish GET and PATCH from an
  unrelated field edit. The `/rev` test cannot distinguish that from a competing Description write.
- FIX / RULE: after a 412, reread once. Retry once with the new revision only when
  `System.Description` is byte-for-byte unchanged from the first read. A changed Description is a
  real configuration conflict and must remain visible rather than being overwritten.

## ADO caps the saved-query hierarchy at `$depth=2` — asking for more returns NOTHING, not less

- SYMPTOM: the binding form's "Project query folder" autocomplete suggested nothing at all, while the
  area-path and iteration-path fields beside it (same control, same metadata read) worked.
- ROOT CAUSE: `buildAdoMetadataUrls` requested `_apis/wit/queries?$depth=5`. That is not clamped —
  it is REFUSED: `HTTP 400 — "A query parameter specified in the request URI is outside the
permissible range: Parameter Name: depth, Acceptable Range: 0 to 2"`. `getWithRetry` does not retry
  a 400, so `queryFolders` parsed `null` into `[]` on every read. The code's own comment already said
  the cap was two; only the constant disagreed.
- The REST docs do not state the bound. Verified live in the signed-in tab: `$depth=2` → 200,
  `$depth=5` → 400 with that message. `buildQueryFolderChildrenUrl` shares the constant, so the
  per-folder expansion was failing the same way.
- RULE: `QUERY_FOLDER_DEPTH` is 2 and cannot be raised. The metadata reader follows three bounded
  breadth rounds; anything deeper is reached one folder at a time.
- RECIPE (the general one, worth reusing): reach the ADO tab over CDP
  (`--remote-debugging-port=9222`), `Runtime.evaluate` with `awaitPromise` a `fetch(..., {credentials:
"include"})` in that tab's page world, and read the status plus the first 300 characters of the body.
  A credentialed same-origin probe like this settles "does ADO accept this parameter?" in one shot,
  with no writes and no repro.

## A drop that no row owns must still land where the insertion line promised

- SYMPTOM: on Project Tracking, some drags ended with the insertion line visible and the item not
  moved — no error, no log line. Reproducible by releasing over the indentation beside an open branch.
- ROOT CAUSE: two of them. (1) `childrenContainer` carries `margin-left:10px; padding-left:2px`, so a
  ~12px vertical strip down every nested branch belongs to NO registered `dropZone`; `dragover` there
  never calls `preventDefault`, so the browser fires no `drop` at all. (2) `completeDrop` called
  `endSession()` BEFORE checking its plan, so an inner zone that could not answer the drop destroyed
  the session an outer zone still needed to plan from.
- FIX / RULE: the controller records the plan the indicator is SHOWING (`session.preview`). On
  `dragstart` it also listens on the smallest element containing every registered row, keeping the
  drop accepted while a line is on screen and committing that plan on release; `completeDrop` falls
  back to the same plan and no longer ends the session on a plan it could not resolve.
- Do NOT commit on `dragend` instead: Escape-cancel and release-outside are indistinguishable there
  (both report `dropEffect: "none"`), so that would move items the reader deliberately let go of.
- The container is re-derived on `reset()` (each render pass). A test that only drags partway leaves a
  live session with document-level listeners, so `DragReorderController.test.ts` resets every
  controller it built in `afterEach` — without that, one test's preview answers the next test's
  `dragover`.

## Every view that persists a reorder writes ONE shared order — rank against a LEVEL, never a screen

- THE TRAP: Project Tracking, the catalog and (formerly) Sprint all persist a drag through the same
  `enqueueReorder` → `_apis/work/workitemsorder`, falling back to writing `IMPORTANCE_FIELD`
  directly (ADR-042). That field is per work item, and every view sorts `MANUAL_ORDERING_POLICY` on
  it. There is no "Sprint order" and "Project Tracking order" — there is one order.
- Sharing the field is fine. What is NOT fine is disagreeing about what a level is. Sprint passed the
  lane/column CELL as `siblingIds`: filtered by sprint, roster, lane, project, marker and activity,
  partitioned by area path and board column, and mixing parents.
- WHY THAT BREAKS THE OTHER BOARD, and it is not the obvious reason: a tree board only cares about the
  RELATIVE rank of true siblings. Two siblings land in different Sprint cells whenever they differ in
  state or area path — the normal case — so renumbering one cell moved one past the other while the
  user never saw them together. Nothing errors; both boards just show an order nobody chose.
- Cross-parent neighbours also make `workitemsorder` answer `TF400486` ("outside of its immediate
  parent") EVERY time, so the common gesture never reached ADO's arithmetic at all — it fell straight
  into the hand-written renumber, which stamps contiguous ranks over the whole `siblingIds` run.
- RULE for any view that DOES reorder: `siblingIds` is the moved item's own level — its parent's
  children, or the root level — in post-drop order, and it must NOT be narrowed by any interactive
  filter (ADR-041). Derive the neighbours from the level, not from whatever row is adjacent on screen.
- **Sprint's answer was to stop reordering entirely.** Scoping each move to the card's real level was
  built and worked, but the rule it forced on the user — a card may only be dropped among the run its
  own parent occupies — stayed incomprehensible even with the reason printed on the dragged card. A
  Sprint drag now only moves a card to another cell (state, area path, or both in one patch), and its
  write queue is constructed with no reorder writer so the capability cannot come back by accident.
- WATCH FOR: any new view that persists a reorder. Ask what its `siblingIds` are a level OF. If the
  answer mentions the query, a filter, a column or a lane, it is wrong — and if the view cannot show
  a real level, it should not offer the gesture.

## A successful ADO reorder can leave mixed work-item types unmoved

- SYMPTOM: Project Tracking accepted a drag but the item sometimes stayed where it started, most
  often in a sibling level mixing Bugs and User Stories.
- ROOT CAUSE: ADO can answer the team backlog-order request successfully while assigning a rank in
  the moved type's own backlog space, outside the visible neighbours' ranks. The direct-rank fallback
  also treated an existing neighbour with no `StackRank` like an absent start/end boundary, so it
  could rank only the moved item while the unranked neighbour still sorted last.
- FIX / RULE: after every accepted order response, read the full destination level and verify that
  the moved rank is strictly between its requested neighbours. Keep any valid server rank; directly
  correct an out-of-interval rank. If either immediate neighbour exists but is unranked, renumber the
  full level so every requested adjacency can be represented.

## A team roster can contain groups, and the Core API never expands them

- SYMPTOM: Sprint View showed two member pills for `SFDA-ClientSDKs`, although the team was populated
  through a larger Microsoft Entra group. Work assigned to people inside that group was filtered out.
- LIVE ROOT CAUSE (2026-08-05):
  `.../_apis/projects/{project}/teams/{team}/members` returned two DIRECT entries: one
  `identity.isContainer: true` group and one user. `parseTeamMembers` treated both as people, while no
  code followed the group's descriptor.
- The Core endpoint has no expansion parameter (`$expandIdentity=true` was accepted and ignored).
  The documented Graph membership and legacy IMS `queryMembership=ExpandedDown` endpoints are on
  `vssps`; credentialed MAIN-world fetches to both fail CORS, and the collection-host IMS path is 404.
- Azure DevOps Team settings supplies the working same-origin contract: POST the group's subject
  descriptor to `/_apis/IdentityPicker/Identities` with `queryTypeHint: "uid"`, then GET
  `/_apis/IdentityPicker/Identities/{entityId}/connections` with `connectionTypes=successors` and
  `depth=1`. The response is `{ successors: [...] }`; users carry `localId`, while nested groups
  carry another `subjectDescriptor`.
- FIX / RULE: page direct members first, recursively traverse those direct-successor groups with a
  visited-descriptor set and bounded group count, deduplicate users by `localId`, and drop the group
  containers themselves. If any lookup or connections read fails or is malformed, fail the whole
  roster; a partial membership boundary must never be presented as authoritative.

## A bare `HTTP 400` on a field write (e.g. State → Removed) says nothing — read `detail`

- SYMPTOM: `Work item <id> field write failed: HTTP 400` when setting a User Story's Status to the
  Removed column. The state value written is the column's first mapped ADO state, so the 400 is
  Azure DevOps refusing the transition (process rule, required field, a state the type does not
  have), not a rev conflict (that is 412/409) and not the null-`args` bug below.
- FIX: `updateWorkItemFieldInPage` now returns the raw refusal body as `detail` for every non-conflict
  failure; the worker folds it with `describeFieldWriteFailure` (shared `readAdoErrorMessage`), so the
  log reads `HTTP 400: <ADO message>`. Read that message first — it names the rule or field.
- The page function sits at ESLint's 80-line `max-lines-per-function` limit: interpret/bound bodies in
  the worker, never inside the injected function.

## `chrome.scripting.executeScript` DROPS null-valued `args` properties (clearing a field → HTTP 400)

- SYMPTOM: clearing an ETA from the All Projects Catalog View logged
  `Work item <id> field write failed: HTTP 400` / `Field write for item <id> →
"Microsoft.VSTS.Scheduling.TargetDate" failed (base rev 9)`. Setting a date worked. Same code path
  on every view, so it was never catalog-specific.
- DO NOT re-diagnose this as a rev/412 conflict, an ADO op-support question, or a stale `dist`. All
  three were checked and are wrong.
- ROOT CAUSE: `chrome.scripting.executeScript` serializes `args` and **removes every property whose
  value is `null`, at any depth** — the KEY disappears, not just the value. `{ value: null }` arrives
  in the page as `{}`. `updateWorkItemFieldInPage` then read `config.value === null` as false, took
  the "set a value" branch, and emitted `{ op: "add", path: "/fields/…" }` with no `value` at all.
  Azure DevOps answers that with `HTTP 400 — "Value cannot be null."`
- Values RETURNED from the page keep their nulls. Only `args` are affected.
- FIX / RULE: any injected config whose `null` MEANS something travels through
  `encodeInjectedConfig` (`common/browser/injectedConfig`) — `args: [encodeInjectedConfig(config)]` —
  and the injected function parses it back. A JSON string crosses intact. This also silently broke
  `baseValue: null` (rebase quietly disabled), nested `additionalFields`/`preconditions` values, and
  `reorderWorkItemInPage`'s `parentLinkUrl: null` ("move to top level" would have re-linked to
  nowhere).
- Verified live in the signed-in tab: `[{test /rev},{op:"remove",path:"/fields/<date field>"}]`,
  `add`/`replace` with `""` all return 200 under `?validateOnly=true`; `add`/`replace` with `null`
  return 400 with exactly that message. So the OP was never the problem.
- RECIPE that settled it without writing anything: monkey-patch `window.fetch` in the ADO tab's MAIN
  world to capture-and-block `PATCH …/_apis/wit/workitems/…`, then drive the extension's own control
  programmatically (`.awesomeado-eta__label` click → `.awesomeado-eta__clear` click) and read the
  captured body. Reach the tab over CDP (`--remote-debugging-port=9222`, `Runtime.evaluate` with
  `awaitPromise`). For extension-context checks, open
  `chrome-extension://<id>/options/options.html` via `PUT /json/new?<url>` and evaluate there; the id
  can be scraped from any `chrome-extension://…` URL in the ADO page.

## The options page must not require an ADO _Query_ tab

- SYMPTOM: with no query tab open, the Azure DevOps options tab behaved as if it knew nothing about
  the org/project — empty team, area-path, and work-item-type pickers — even for a user sitting on
  an ADO board, work item, or org home page.
- ROOT CAUSE: `ChromeAdoMetadataReader` resolved its tab through `readCurrentAdoQueryContext()`,
  which filters on `isAdoQueryUrl`. But the query grid plays NO part in either job: org/project is
  parsed from the URL, and the credentialed fetch only needs a first-party ADO page (any of them).
- FIX / RULE: read through `readCurrentAdoTabContext()` — prefer a Query tab, else any open ADO tab.
  When that tab names no project (org home, folder route), address the REST calls at the SAVED
  project via `buildAdoContextUrl(tabHref, configuredScope)`, but only when the saved organization
  matches the tab's; another org's project cannot be read through this org's session.
- The org/project the reader REPORTS stay the tab's own even when the saved project supplied the
  URLs. The options page compares reported-vs-saved to decide whether to offer a proposal
  (`DetectedValueField`), so reporting a saved value back as "detected" would make it offer stale
  updates after the next edit.
- STILL TRUE: with **no** ADO tab open at all there is no credentialed path to ADO (see the MV3 CORS
  note below), so the pickers stay empty by construction. That is why the org/project (and team, and
  types) are stored settings — the page must remain readable and editable from storage alone.
- RULE for that state: SAY SO and TURN THE DEAD CONTROLS OFF. `AdoAccessBannerController`
  (`options/alerts`) resolves `readAdoMetadata() !== null` once, shows the `ado-access-banner`, and
  returns the answer; the composition root gates the only ADO-answerable controls on it — the
  current-team picker and the add-work-item-type button (`AzureDevOpsController.applyEnabledState`)
  and Connect/Pull/Publish (`TeamConfigController.setAdoReachable`; Disconnect is local, so it stays
  on). An empty-but-enabled picker reads as a broken extension, not an unavailable one. Re-checking
  reloads the page: every ADO-backed control is initialized from that same single read.

## A bulk move must not rediscover work after confirmation

- RISK: re-running the source WIQL and reapplying whatever filters happen to be current can add work
  the confirmation never counted, including another team's cards, or make a filter change halfway
  through alter the operation's meaning.
- RULE: snapshot only rendered, assigned Primary-work card IDs in the columns and of the assignees
  the reader left ticked when they confirm. Fresh reads may validate those IDs but never add IDs.
  Atomically test State, Area Path, and Assigned To with the iteration write; a 409/412 gets a full
  fresh pass, never the primary-field-only rebase.
- Unassigned, missing, reassigned, or re-laned cards, and cards that left the ticked columns (Done
  always counts as left), are skipped and reported. The confirmed column/assignee selection and its
  counts remain the operation contract from confirmation through completion.

## Interrupt acceptance needs BOTH the update timeline and Discussion comments

- SYMPTOM: an item tagged Interrupt, accepted, untagged, and later tagged again still painted as
  accepted because the reader looked for any `[ACCEPTED]` note in its history.
- SECOND SYMPTOM (verified live 2026-08-05): two Sprint cards had `[ACCEPTED]` Discussion comments
  1–2 seconds after the Interrupt tag addition but painted as unaccepted. Their update timelines had
  no `System.History` delta at all; a third correctly painted card happened to have the same comment
  in both places.
- FIX / RULE: acceptance is scoped to the latest tag-add revision, but Discussion is the canonical
  note source. A qualifying note must begin with the configured token, matching the marker-reason
  lookup; merely mentioning it later in prose does not accept the Interrupt. Page the work-item
  updates stream by the count actually returned to find the latest `System.Tags` transition from
  absent to present; then page newest-first Discussion comments until the configured token is found
  or a comment older than that transition proves the current lifetime is exhausted. Do not use the
  item's current `ChangedDate`, which moves for unrelated edits, and do not require Azure DevOps to
  echo a Discussion comment as `System.History`.
- Project Tracking's normal notes panels remain bounded by the binding's Updates window, but an
  accepted Interrupt's reason lookup must read the complete discussion. Sprint already does this;
  otherwise Project Tracking can correctly paint acceptance while hiding the older note that proves
  and explains it. Marker-note state is cached by item AND cutoff: Project Tracking paints before
  acceptance settles, so a bounded empty read must never satisfy the all-history request after the
  accepted state repaints the same item object.
- **View all notes** means the complete Discussion history in every enhanced view. The binding's
  Updates window limits inline Project Tracking panels only; it is not an input to the shared item
  command.
- Transport reuses `executeAdoRequestInPage`, so each idempotent page GET gets three bounded retries.
  Keep failed item IDs separate from unaccepted IDs; inability to read evidence is not evidence of
  rejection.

## Sprint Lane selections are shared records, not session filters

- Default Lane paths belong to the Sprint View query binding. Dated `sprintAreaPaths` remain normal
  settings, so file transfer and the compact team work-item payload include both through the existing
  full-config serializer.
- A refresh or sprint change must pull before reading. A Lane change must update the selected sprint
  record and publish through `TeamSprintAreaPathStore`; keeping only `SprintSession.selectedAreaPaths`
  silently loses the team decision.
- A saved sprint record wins over the binding defaults, even when its path list is empty. Defaults
  apply only when no record exists and must not be auto-materialized or published. Prune only records
  with a known finish date, keeping the newest ten completed sprints plus current/future/undated records.

## ADO classification paths contain an `Area` segment that work-item paths omit

- SYMPTOM: **Reset lanes to default** persisted the configured list but the Lane filter showed zero
  selections. Live defaults were `Project\\Area\\Team`, while represented `System.AreaPath` values
  were `Project\\Team`.
- ROOT CAUSE: the classification-nodes API returns paths shaped as `\\Project\\Area\\...`; `Area` is
  the classification structure segment, not part of `System.AreaPath`. The options metadata parser
  stripped only the leading slash and therefore stored values no work item could match.
- FIX / RULE: `parseAreaPaths` removes the structural second segment. Sprint still exact-matches a
  configured path first, then treats a nonmatching `Project\\Area\\...` value as legacy metadata and
  reconciles it to a represented `Project\\...` lane. Reset persists the reconciled paths so existing
  bindings repair themselves without misreading a real, exact lane named `Area`.

## The saved-query hierarchy is read ONCE, then a folder at a time — measured limits on `_apis/wit/queries`

- SYMPTOM: the binding form's **Project query folder** suggestions were missing folders, twice. The
  first attempt (walk every folder ADO reported as `hasChildren` with no `children`) was ALSO the
  cause of a "the page takes forever to load" report — and so was the three-round fix that replaced
  it, for the same reason at a smaller scale.
- MEASURED on `o365exchange/O365 Core` by probing the signed-in tab:
  - A folder at the depth boundary comes back with `hasChildren: true` and **no `children` key at
    all** — never an empty array (`emptyChildArrayFolders: 0`). That omission is the expansion signal.
  - A node's `children` is capped at **1000**. `Shared Queries` returned exactly 1000 direct children
    (444 of them folders), and **`$top` is ignored** (`$top=5` still returned 1000). There is no
    `$skip` on this endpoint, so the children past 1000 are simply unreachable.
  - There were **800** boundary folders at depth 2 alone, so any fixed request budget (the first fix
    used 200) silently drops most of the tree, and lifting the budget means ~800+ requests that each
    reveal more.
  - `$filter` DOES search the whole hierarchy at any depth and returns full paths, but it matches
    **query names only** — every probe returned `folders: 0`. A folder is only discoverable through a
    child query whose name happens to match, so it cannot enumerate folders either.
- RULE: **never issue a depth above 2 or attempt an unbounded crawl.** Nor a bounded one: three
  breadth rounds still cost ~800 dependent requests at round 2 alone, and the "Project query folder"
  box took minutes to fill because of it. The metadata read performs **exactly one** `$depth=2`
  request, which is where the folder autocomplete starts. Anything deeper is read on demand, one
  folder at a time, by `ChromeQueryFolderReader` (`buildQueryFolderChildrenUrl`), triggered when the
  user names or picks a folder (`QueryFolderVocabulary.expand`) — and only when that folder's
  `hasUnreadChildren` says ADO held something back, so a leaf folder costs no request at all. A typed
  path always stays valid, so an unreachable folder is never a dead end.

## A binding Save was immediately undone by Sprint's team pull

- SYMPTOM: Options reported `Saved.`, but default area paths vanished on reload and were absent from
  file export. Diagnostics showed `Rebound query ...`, then about 200 ms later `Replaced all query
bindings ...` / `Pulled team configuration ...`.
- ROOT CAUSE: the local `bind` notified the open Sprint view, its settings-backed redraw performed the
  mandatory team pull, and the older work-item payload replaced the just-saved local map.
- FIX / RULE: while connected, publish the complete proposed binding map first, then perform the
  local `bind`/`unbind`. Never expose a team-shared binding mutation locally before its authoritative
  work-item snapshot has accepted it. A publication failure leaves local state unchanged.
- The rule binds every surface, not just Options. The content script's project-lifecycle commands
  (create/delete a project's tracking query) were local-only, so a deleted query's binding was
  restored by the next pull and the shared work item grew a permanent dead entry. They now go through
  `TeamSharedQueryBindingWriter` (`common/settings-transfer`), wired at the content composition root.
- The same race applies to Azure DevOps settings: changing a team, sprint count, work-item mapping,
  hierarchy, or marker tag notifies the open view before an explicit Publish can run. The options
  controller now writes those fields through `TeamSharedSettingsStore`, which publishes the proposed
  full settings snapshot first and only then exposes the partial local write. Rapid edits are
  serialized so each proposal includes the preceding accepted edit.
- RULE for the next surface: do not rely on remembering this. The two stores are structurally
  identical, so the wrong one type-checks and the mistake lives in a coverage-excluded composition
  root. A control that edits settings declares `ITeamPublishingSettingsStore`; the pull and import
  paths declare `LocalSettingsAccess`; `createTeamSharedSettings` takes the plain store inline so it
  is never in scope to be mis-wired (ADR-074). Appearance had the identical defect and was found only
  once the stores were separated by type.

## Sprint must paint before Interrupt acceptance settles

- LIVE SYMPTOM: tree and roster reads completed, Diagnostics logged `Sprint View loaded`, but the
  surface stayed on `Loading spring data...` while the current-lifetime acceptance read remained
  pending.
- FIX / RULE: acceptance is post-paint enrichment in both views. Sprint starts with empty acceptance
  state, then generation-guards the asynchronous result and repaints only the still-current sprint.
  Team-config publication after a Lane change is likewise fire-and-forget; a shared publish must
  never hold the board blank.

## Sprint child popup actions had three independent gaps

- SYMPTOMS: completion initially did nothing; title dragging dimmed the row but never started a
  native drop; and resolving kept the popup open while reactivating closed it.
- ROOT CAUSES: `ChildItemsBadge` received no `onToggleDone`; the owning card's bubbled `dragstart`
  handler called `preventDefault()` for every non-card target, canceling the child title's valid drag;
  and a repaint detached an open popup without releasing its document dismissal listeners, so the
  old listener handled the next pointerdown and cleared the rebuilt popup's remembered-open state.
- FIX / RULE: Sprint maps check to Done and uncheck to Active through the shared write queue. Card
  drag handlers ignore bubbled child drags rather than canceling them. Before a completion repaint,
  the badge explicitly closes the old popup to release listeners, preserves the logical open ID, and
  reopens the rebuilt popup. The owning card's Done state gates checkbox, assignee, ETA, and sibling
  drag together.

## A clipped popup host became viewport-fixed and misaligned inside a transformed ancestor

- SYMPTOM: Sprint's Assigned To picker opened far above and to the right of its card control.
- VERIFIED LIVE (2026-08-01): the Sprint-specific style put `overflow:hidden` on the relatively
  positioned Assigned To root. `popupHost` correctly treated that narrow root as a clipping ancestor
  and escaped the 200px picker to `position:fixed`, but a transformed board ancestor established a
  fixed-position containing block, so viewport coordinates resolved against the wrong origin.
- FIX / RULE: never put clipping overflow on an element that also hosts a popup. Keep the host
  overflow-visible and apply ellipsis to the trigger text itself. This preserves truncation while
  allowing the popup to remain absolutely positioned under its control.
- SECOND SYMPTOM: Sprint card Assigned To and `?` popups sometimes did nothing on cards at the bottom
  of the board (Bugs were incidental). `?` lit up as if open but showed nothing; Assigned To showed
  nothing at all.
- SECOND ROOT CAUSE (verified 2026-09-29 in real Edge layout): the lane viewport legitimately clips
  its horizontally shifted grid, so a bottom card's popup escaped to `position:fixed`. The grid's
  `transform` plus `will-change:transform` made that grid the fixed-position containing block, so
  viewport coordinates resolved against the grid. The `?` popup landed at y=1250 in an 874px
  viewport. The picker was partly visible, but focusing its search box scrolled the clipped lane.
  The popup host closes escaped popups on any outside scroll, so the picker closed within frames.
- SECOND FIX / RULE: horizontally synchronize popup-bearing grids with relative `left` offsets, not
  transforms. No transformed, `will-change:transform`, filtered, or contained ancestor may sit
  between an escaping popup and the viewport.
- RECIPE (real layout without touching team data): bundle a harness that renders `sprintView` with
  the test file's fake services (`esbuild --bundle --format=iife`), open it as a `file://` page in
  the CDP browser (`PUT /json/new?<url>`), click triggers, and hit-test popup points with
  `document.elementFromPoint`. Re-apply the suspect style in-page to compare before and after. Do
  not change Sprint Lanes on a live board to find cards; it publishes team-shared configuration.

## A 100%-opaque sticky header was transparent because its base CSS token did not exist

- SYMPTOM: Sprint column titles remained transparent while sticky even after their backing was
  increased to 100% opacity; scrolling cards were visible through the titles.
- VERIFIED LIVE (2026-08-01): `--control-background` resolved to an empty string. Applying the stored
  sticky value made computed `background-image` equal `none` and `background-color` transparent.
- ROOT CAUSE: `--control-background` is not part of `ThemeDefinition` and none of AwesomeADO's themes
  defines it. An unresolved `var()` invalidated the entire layered `background` declaration,
  including the semantic status tint before it. After that token was fixed, the title still appeared
  opaque because its sticky `board-header` ancestor painted a solid `--background-color` immediately
  behind it; changing the child's alpha could not reveal the cards beneath that ancestor. Finally,
  stuck-state detection compared the header's viewport coordinate with a scrollport-relative inset.
  Because the enhanced-view scroller begins below ADO's top chrome, `data-stuck` never activated and
  the configured sticky background was never selected.
- FIX / RULE: Sprint surfaces derive their backing from required theme token `--background-color`.
  Each title owns a separate backdrop containing the fully composed theme color; one
  `STICKY_HEADER_OPACITY` value applies directly to that backdrop while the label stays crisp. The
  sticky ancestor stays transparent, and stuck detection adds the Sprint root's direct parent
  scrollport viewport top to the CSS inset. Observer installation is deferred one microtask after
  paint so the Sprint root is mounted before binding directly to that scrollport. Before tuning alpha,
  inspect the full live paint stack: verify every custom property resolves, no ancestor supplies an
  opaque backing, and the actual scroll event activates `data-stuck`.

## A destination outline disappeared under Sprint's sticky title backdrop

- SYMPTOM: drag-target highlighting looked like a border while column titles were at rest, but the
  border disappeared when the title row became sticky.
- ROOT CAUSE: the heading's negative-offset outline occupied the same interior pixels as its
  absolutely positioned backdrop. The 90%-opaque sticky backdrop painted over that interior outline;
  the quieter resting backdrop only made the layering defect less obvious.
- FIX / RULE: paint interactive title framing on its own absolute layer after and above the backdrop,
  with a transparent border at rest. Do not put an inset outline or box shadow on the heading when a
  positioned child owns its visible surface.

## Query-definition HTTP 0 can be a stale in-memory MV3 worker

- SYMPTOM: Sprint View stops at `Could not load query definition (HTTP 0)` while the iterations read
  immediately succeeds. Reloading or rebuilding `dist/` alone does not repair it.
- VERIFIED LIVE (2026-07-31): the exact query-definition URL returned HTTP 200 with WIQL from the
  ADO tab's MAIN world, and the service worker's on-disk script contained
  `awesomeado:load-query-definition`, but sending that message from AwesomeADO's live isolated
  execution context resolved `undefined`.
- ROOT CAUSE: `fetch(location.href)` in the worker reads the current script file from disk; it does
  not prove the already-running worker evaluated that file. The in-memory worker still ran the old
  bundle, which had the iterations listener but not the newer query-definition listener.
- FIX / RULE: reload the extension first, then reload the ADO tab so both worker and content script
  come from the same build. A reply of `undefined` is now logged as an unhandled/stale worker instead
  of HTTP 0. Query-definition replies also preserve URL-build, injection, network-retry, invalid-JSON,
  and HTTP failure stages, while background logs record request arrival and outcome.

## Release validation rejected a correctly immutable tag ruleset

- SYMPTOM: `Verify owner-controlled version tag policy` exited at its final `jq -e` check even though
  `immutable-version-tags` was active and contained only update and deletion restrictions.
- ROOT CAUSE: GitHub's detailed repository-ruleset response omits the update rule's `parameters`
  object when `update_allows_fetch_and_merge` is disabled. Comparing the missing property directly
  with `false` fails because jq reads it as `null`.
- FIX / RULE: normalize the optional API property with
  `(.parameters.update_allows_fetch_and_merge // false) == false`. This still rejects an explicit
  `true` while accepting both representations of the disabled/default policy. The live payload on
  2026-07-30 returned `{ "type": "update" }` with no `parameters` object.

## Release publication required an impossible owner-enforced policy

- SYMPTOM: `Publish immutable per-build prerelease` stopped with an owner-enforcement error after
  all repository ruleset checks passed.
- ROOT CAUSE: `RazMake/AwesomeAdo` is personal-account-owned. Its repository-level **Enable release
  immutability** setting yields `{ enabled: true, enforced_by_owner: false }`; the second flag means
  an organization owner imposed the policy and cannot be true for this repository.
- FIX / RULE: require strict `enabled === true` at publisher entry and recheck it immediately before
  an official draft is published. Do not require `enforced_by_owner` unless the repository moves to
  an organization and the release trust model is deliberately revised. A 404 from the endpoint means
  the read token lacks repository Administration read access or immutability is not enabled.

## Team configuration Description was "not valid JSON" after a successful publish

- SYMPTOM: Pull logged `ConfigImportError: The selected file is not valid JSON` even though Publish
  had written a valid serialized configuration to the configured work item.
- ROOT CAUSE: Azure DevOps can return a multiline `System.Description` with HTML entities even when
  `/multilineFieldsFormat/System.Description` was set to Markdown. The live API returned
  `{&quot;awesomeAdoConfigVersion&quot;:...}` without an HTML element wrapper. A prefix check mistook its
  opening `{` for proof that it was already JSON and skipped entity decoding.
- FIX / RULE: `fetchTeamConfigInPage` first unwraps an optional Markdown code fence and accepts text
  unchanged only when `JSON.parse` actually succeeds; otherwise it parses the value as inert HTML and returns
  `body.textContent`, which removes ADO's wrapper and decodes entities before `importConfig`. Team
  Publish uses `exportCompactConfig` so Description contains one-line JSON without indentation;
  file Export remains intentionally human-readable.

## Primary Work classification and team configuration

- Live comparison on 2026-07-31 confirmed `settings.workItemTypes` in synced storage and work item
  `7679519`'s published Description both retained `isPrimaryWork: true` for User Story and Bug.
- The loss case is a legacy format-1 payload that predates `isPrimaryWork`: importing its otherwise
  complete `workItemTypes` setting would normalize every missing flag to unchecked and replace local
  classification. Format 2 makes the field authoritative. A format-1 list with no classification
  property preserves current Primary Work by type name; a legacy list carrying any such property is
  treated as aware, and format 2 can authoritatively clear every checkbox.
- Keep team-pull and file-import regression tests at their store-write boundaries; testing only the
  settings normalizer does not prove transfer migrations retain the setting.

## Expand-all and collapse-all changed arrows but not child rows

- SYMPTOM: Project Tracking's header buttons changed every twisty's glyph and `aria-expanded`, but
  the child rows stayed in their previous visible state. Individual twisties still worked.
- ROOT CAUSE: the item-hover refactor inserted an `item-surface` around each row and its details,
  leaving the children container as that surface's sibling. The header buttons re-located children
  from the row's immediate parent, which was now the surface, while individual twisties retained a
  direct reference to the correct container.
- FIX / RULE: locate a twisty's owning `awesomeado-tracking__item`, then select only its direct
  `awesomeado-tracking__children`. Bulk-control tests must assert the child container's `display`
  state as well as the glyph and ARIA metadata; metadata-only assertions accepted this broken UI.

## Filtered child rows must not leave an empty twisty

- SYMPTOM: Project Tracking showed a twisty for an item, but expanding it revealed nothing. Live
  inspection of item `7703691` found one real child that the configured resolved-age window hid.
- ROOT CAUSE: the row offered a twisty when its raw child collection contained a renderable type,
  while the recursive renderer separately removed children absent from the pass's visible-id set.
- FIX / RULE: decide whether a row has expandable children with the same type and visibility checks
  used to render those direct child rows. Expansion tests must first expose a real child branch;
  asserting only that a twisty toggles can accidentally bless an empty filtered branch.

## Follow ADO stayed dark after Azure DevOps switched to Light

- SYMPTOM: an already-mounted enhanced view stayed on AwesomeADO's Dark palette after Azure DevOps
  switched to its Light theme.
- ROOT CAUSE: `EnhancedViewSurface` resolved `auto` only when the synced AwesomeADO setting changed
  or the overlay mounted. Azure DevOps changes root/body classes and their CSS tokens, but the
  AwesomeADO setting remains `auto`, so neither path ran again.
- FIX / RULE: while `auto` is active, observe only `class`/`style` changes on ADO's root and body and
  re-resolve the concrete palette. Do not observe the whole subtree's attributes: view controls
  change their own classes/styles frequently, which would add churn and can make theme writes
  self-triggering. Disconnect the theme observer for concrete themes and when the surface restores.

## A drop aimed BETWEEN two rows was silently discarded

- SYMPTOM: dragging a Project Tracking row onto the row above it (a swap) sometimes did nothing at
  all — no error, no logged refusal, no visual breakage; the gesture simply evaporated. Intermittent,
  and most likely when aiming right at the boundary between two rows, which is exactly where a reader
  aims to land above or below an item.
- ROOT CAUSE — TWO independent defects producing the same symptom, both of them "the pointer ended
  up over no registered drop target":
  1. `DropIndicator`'s line was `height:2px; margin:1px 0`, a real 4px block in normal flow. Showing
     it pushed the target row (and everything below) DOWN by 4px — sliding the row out from under the
     pointer that was hovering its top edge. `dragover` then fired on the container, which registers
     nothing and so never calls `preventDefault()`; the browser refused the drop. The line stays on
     screen (it is only cleared by a preview over a registered row, or by `dragend`), so the drag
     LOOKED accepted right up to the release.
  2. `.awesomeado-tracking__item-surface` carries `padding-bottom: 4px`, which sits INSIDE the
     wrapper but OUTSIDE the `row` line element that the controller listened on. That 4px band
     between every pair of rows reached no `dragover`/`drop` handler at all — and, because no preview
     ran there, it did not even clear the previously shown line.
- FIX / RULE: **drag feedback must never take layout space** — the line is now `margin:-1px 0`
  against its 2px height, so it paints over the boundary and advances nothing. And **a row's drop
  target must cover every pixel the row owns**: `DraggableRow.dropZone` (defaulting to `row`) lets an
  owner nominate a wider element; Project Tracking passes the item surface. Only the TARGET widens —
  `dropSide` still measures `row`, so an insertion never re-anchors itself to a description or notes
  panel the reader happened to have open. The surface is a sibling of the children container, not its
  ancestor, so widening it cannot capture a nested row's events.
- WATCH FOR: any future drag affordance that inserts itself into the flow, and any row chrome
  (padding, margins, separators) added outside the element the controller listens on.

## A popup reorder immediately previewed a hierarchy change

- SYMPTOM: grabbing a rolled-up child immediately showed the reparenting marker instead of keeping
  the drag in the child popup for same-parent ordering.
- ROOT CAUSE: the popup is nested inside its owning tree row. A no-op `dragover` on the grabbed popup
  row was not claimed by that row, so it bubbled into the outer tree row and the shared controller
  legally interpreted the same event as a one-level promotion.
- FIX / RULE: when a popup drag event originated inside `dragSurface`, an outer target outside that
  surface must stop the bubbled event without planning a move. A real event whose target is outside
  the popup still closes it and continues as a hierarchy drag. Regression tests must nest the popup
  surface inside the owning row; sibling-only fixtures cannot expose this propagation path.

## The release workflow originally rejected the personal-account repository

- SYMPTOM: successful `main` CI runs are followed by skipped Release runs even when release variables
  or secrets are believed to be configured.
- VERIFIED LIVE STATE (2026-07-30): `RazMake/AwesomeAdo` is public but its owner type is `User`; the
  tracked `.github/release-baseline.json` on `main` is still `disabled`; no active tag rulesets or
  releases are publicly visible. The available token cannot read Actions variables or secrets, so
  their presence is not independently known.
- ROOT BLOCKER: `release.yml` accepted only tag rulesets whose `source_type` was `Organization` and
  whose organization-only repository-name condition targeted AwesomeAdo. A personal repository can
  create repository rulesets, but it cannot produce that API shape.
- FIX / RULE (ADR-057): both release policy checks require `source_type == "Repository"`,
  `source == "$GITHUB_REPOSITORY"`, and the exact tag ref conditions/rules. Repository rulesets have
  only `conditions.ref_name`; never restore `conditions.repository_name` to this workflow.
- ACTIVATION ORDER: configure both repository rulesets and the release App before establishing the
  baseline marker. Pushing only the marker still fails at the next missing trust control.

## A popup reopened during repaint snapped back to its trigger's top-left

- SYMPTOM: after dragging a rolled-up child to a new position, its popup stayed open but moved from
  its correctly adjusted location to the top-left corner of the child-count chip.
- ROOT CAUSE: the successful write repainted the board and rebuilt `ChildItemsBadge` with
  `initiallyOpen`. The control opened synchronously while its new root was still detached, so
  `popupHost` measured a zero-size box and correctly skipped viewport/clipping correction. The raw
  `position:absolute; left:0; top:100%` anchor then became visible once the tree was mounted.
- FIX / RULE: any popup automatically restored across a repaint must open only after its rebuilt
  trigger is connected. `ChildItemsBadge` queues the auto-open to a microtask, verifies
  `root.isConnected`, and lets `popupHost` run the same measured placement used by the initial click.
  Geometry-dependent integration tests must mount the rendered root before asserting that reopen.

## One unknown `workitemsbatch` field rejected the WHOLE tree and looked like an empty query

- SYMPTOM: Project Tracking said the query returned no items even though ADO's query showed items;
  Diagnostics had no error. This appeared immediately after Priority was added to the requested
  fields.
- ROOT CAUSE: the built-in Priority reference is `Microsoft.VSTS.Common.Priority`, not
  `System.Priority`. ADO rejects an entire `_apis/wit/workitemsbatch` page when any requested field
  is unknown. `fetchAdoTreeInPage` then converted that non-OK response into `null`, contributed zero
  items, and the loader logged a successful zero-root parse.
- FIX / RULE: field reference names shared by reads and writes live in `common/ado/adoApi.ts`;
  Priority uses `PRIORITY_FIELD`. WIQL/batch failures return a structured `{ stage, status }`, and
  `MessagingWorkItemTreeLoader` MUST emit an error log carrying both the message and that detail.
  A tree whose relation ids are not all present in the hydrated batch is also a load error and is
  logged as incomplete/malformed data. Empty server data and failed hydration never share a shape.
- TEST THE BOUNDARY: a non-OK batch test must assert a structured batch failure, and the loader test
  must assert `logger.error` receives the stage/status. Testing the parser with matching fixtures
  cannot prove a field reference is accepted by ADO.

## `executeScript` args must be JSON-serializable — an optional one is an `undefined` HOLE

- SYMPTOM: `Work item 7623516 field write failed: exception.` — no HTTP status anywhere, because no
  request was ever sent. Appeared the moment a 7th optional positional argument (`comment`) was added
  to `updateWorkItemFieldInPage`, while the 6th (`multilineFormat`) was `undefined` for that call.
- ROOT CAUSE: `chrome.scripting.executeScript` requires **every entry of `args` to be
  JSON-serializable, and `undefined` is not.** A trailing `undefined` had been tolerated; an
  `undefined` with a defined argument AFTER it is a hole in the middle of the array, and Chrome
  rejects the entire injection. The background's `catch` reported that as a bare `"exception"`, which
  is indistinguishable from a closed/restricted tab — and reads exactly like a rejected write.
- FIX / RULE: **an injected function takes ONE config object, never an argument each.** Optional
  _properties_ simply disappear when the object is serialized, so the config keeps growing safely.
  This is why `FeatureCrewApplyConfig` is shaped that way; `UpdateWorkItemFieldConfig` now matches.
- The background now returns `injection failed: <message>` instead of `"exception"`, so "the tab went
  away" and "we passed something unserializable" are told apart from the board's log alone.
- WATCH FOR: this is a runtime-only failure. `pnpm typecheck` is perfectly happy with an optional
  positional argument, and every unit test calls the function DIRECTLY — never through
  `executeScript` — so the suite cannot see it either. Any change to an injected function's
  parameters must be exercised in a real browser.

## Posting a comment BUMPS `System.Rev` — a field write after one always fails HTTP 412

- SYMPTOM: the marker-tag command ("Tag with Blocked") recorded its comment and then logged, for
  every single use: `Field write for item 7623516 → "System.Tags" failed (base rev 12)` / `HTTP 412`.
  The item ended up commented but never tagged.
- ROOT CAUSE: Azure DevOps creates a **new work item revision** when a comment is posted through the
  comments API. Every field patch this extension sends is guarded by `{ op: "test", path: "/rev" }`,
  so the tag write that followed carried a rev that was already one behind and ADO rejected the whole
  patch. The comments API reports **no** new rev in its response, so there is nothing to re-bind to —
  `currentRev()` cannot recover it, and neither can the queue.
- FIX / RULE: **everything one user action changes on one item goes in ONE JSON Patch.** A comment
  explaining a change is written as a `/fields/System.History` op **in the same patch** as the field
  (`WorkItemFieldWriteRequest.comment` → `updateWorkItemFieldInPage`), so both are one revision:
  they land together or neither does. See the `batch-work-item-writes` skill.
- Do NOT "fix" this by reordering the two writes. Field-then-comment merely moves the failure: the
  item changes and the comment explaining it can still fail, which then needs a compensating undo
  that can itself fail. Two writes is the bug; one patch is the fix.
- `System.History` is an **HTML** field, so the MAIN-world patch escapes `& < >` and turns newlines
  into `<br>`. A comment written there still shows up in the Comments API the notes panel reads.
- Related, already recorded below: reordering also bumps `System.Rev` but the order API never reports
  the new one — the worker re-reads it now, for the same reason a note write does.

## A cached `System.Rev` goes stale ON ITS OWN — `baseValue` is the one licensed rebase

- SYMPTOM: the SAME `HTTP 412` as above (`Field write for item 7623516 → "System.Tags" failed (base
rev 15)`) reappearing on a marker-tag command that was ALREADY one patch. One patch was still the
  right fix; it just is not the only way a rev goes stale.
- DO NOT re-diagnose this as "two writes". Check the patch first (`comment` rides in it?). If it does,
  the rev drifted between the board's last read and the write.
- ROOT CAUSE: several things advance `System.Rev` **without reporting the new value**, so the board's
  cached `item.rev` silently falls behind and EVERY later write on that item is refused until the
  board is reloaded: a drag-reorder (`_apis/work/workitemsorder`), the ADR-042 rank fallback, a note
  posted through the comments API, and anyone editing the item in ADO's own tab.
- FIX / RULE: a change **derived** from a field's current value passes that value as `baseValue`
  (`ItemFieldChange` → `QueuedFieldWrite` → `WorkItemFieldWriteRequest` → `UpdateWorkItemFieldConfig`).
  On a 412/409 the injected patch re-reads the item and retries ONCE against the server's rev — but
  only while the field still holds `baseValue`. A field that moved is still reported as a conflict,
  so ADR-030's "no auto-rebase" still holds for the case it was written for.
- The retry passes `mayRebase: false`, so it can never loop against an item that is moving.
- Comparison is a trimmed string compare, which is exact for `System.Tags` because
  `formatWorkItemTags` joins with ADO's own `"; "`. A field whose stored form differs from what the
  extension would write simply never rebases (it fails as before) — it can never rebase wrongly.

## A note posted from the panel left the board's rev behind — now the item is re-read

- SYMPTOM: after adding or correcting a note in the notes panel, EVERY later change to that item was
  refused (`HTTP 412`) until the board was reloaded — status, assignee, ETA and child completion hard
  failed, while title / description / sprint / area path survived only because they pass `baseValue`
  and burn their one licensed rebase on it.
- ROOT CAUSE: the two entries above, reached from the other end. `NotesPanel.submitNote` wrote through
  `IWorkItemNoteWriter` (the comments API), which bumps `System.Rev` and reports nothing about the
  item — so nothing folded a new rev onto `TrackedWorkItem` and `currentRev()` kept handing out the
  pre-note value. The "one JSON Patch" rule does not reach this case: a discussion note IS the user's
  action, not the explanation of another one, so there is no field write to ride along with.
- FIX / RULE: **anything that writes a work item must leave the item's rev current.** The injected
  `writeWorkItemNoteInPage` now takes a `workItemUrl` and re-reads the item after the note lands;
  `rev` travels back on `WriteWorkItemNoteResponse` → `NoteWriteResult` → the panel's
  `onItemRevision` callback → `item.rev` at all three notes surfaces (row panel, marker-reasons pill,
  "View all notes"). The extra GET is the price of an API that reports no rev.
- The note is already stored when that read happens, so a failed re-read reports **no rev** rather
  than a failed write — telling an author their stored note was lost invites a duplicate.
- `writeWorkItemNoteInPage` took positional arguments; `workItemUrl` is optional, so it had to become
  a config object first (an `undefined` entry in `args` makes `executeScript` reject the injection).

## A reorder left the board's rev behind too — the item AND every renumbered sibling

- SYMPTOM: after dragging a card, the next edit to it failed — `Work item 7691600 field write failed:
HTTP 412` / `Field write for item 7691600 → "System.State" failed (base rev 9)`. Identical shape to
  the note bug above, and the same root cause reached from a third direction.
- ROOT CAUSE: the backlog rank IS a field on the item, so `_apis/work/workitemsorder` creates a
  revision — but it answers with POSITIONS only and never mentions the rev. `reorderWorkItemInPage`
  was reporting the rev from the RE-PARENT patch, which the ranking then superseded; on a pure
  reorder (parent unchanged) it reported no rev at all, so `item.rev` never moved.
- SECOND, WIDER INSTANCE: the ADR-042 rank fallback (`writeWorkItemRanksInPage`) patches a rank onto
  every item in the level and reported only which ids landed. A renumber therefore left EVERY sibling
  holding a stale rev — so the 412 could hit a card the user never touched.
- FIX / RULE: the worker re-reads the item with the new `readWorkItemRevInPage` once a move has
  settled (`withCurrentRev` in `background/index.ts`), and the rank writer now returns `revs` which
  `applyRankFallback` folds onto `RankWrite` → `applyRanksToTree` / `applyReportedRanks` → `item.rev`.
- The rev read is its OWN injected function, not more lines inside `reorderWorkItemInPage`: that
  function was already at the `max-lines-per-function` ceiling, and every line inside an injected
  function is a line no unit test can reach. Splitting it satisfied the linter by improving the code
  rather than by silencing it.
- A failed rev read reports NOTHING (`null`), never a guess — the move has already landed, and a
  fabricated rev would poison the very next write.
- Guard revs with `Number.isFinite`, not `typeof rev === "number"`: `NaN` passes the typeof check and
  then serializes into the next patch's `test /rev` as `null`, failing every write from then on.

## An identity PRECONDITION is compared literally — the sign-in address always fails HTTP 412

- SYMPTOM: Sprint bulk move failed on EVERY card (`Work item 7607727 field update failed: HTTP 412` /
  `Field write for item 7607727 → "System.IterationPath" failed (base rev 8)`), while the same move
  from a single card's right-click menu worked. The run then ground through its pass budget retrying,
  which is why cancelling and reaching the log felt stuck.
- DO NOT re-diagnose this as a stale rev. The rev was CURRENT (the item really was at rev 8) and a
  request carrying `preconditions` deliberately never rebases, so a `baseValue` cannot mask it either.
  The difference from the working single-item command is the preconditions, not the rev.
- ROOT CAUSE: `{ op: "test", path: "/fields/System.AssignedTo" }` is compared **literally** against
  the identity's stored display form. Setting an identity resolves whatever handle it is given, so
  `identityFieldValue`'s sign-in address is right for a WRITE and wrong for a TEST.
- FIX / RULE: guard an identity field with `identityTestValue` (`Display Name <unique.name>`), write
  it with `identityFieldValue`. Verified live against work item 7607727 — `Razvan Popov
<razvanp@microsoft.com>` → 200; `razvanp@microsoft.com`, `Razvan Popov`, `<razvanp@microsoft.com>`,
  the identity GUID, and a case-shifted display form → 412 each. `System.State` and `System.AreaPath`
  test fine as plain strings.
- RECIPE for any "which op is ADO refusing?" question: send a patch of ONLY `test` ops from the ADO
  tab's own console/MAIN world. Nothing is written, `200` means every test passed and `412` means one
  did not, so tests can be bisected one field at a time against a real item.
- A permanently conflicting item no longer costs the whole run: a card is re-validated on a fresh
  pass at most three times before it is reported as failed.

## Clearing a tag "succeeded" and changed nothing — `add` APPENDS to `System.Tags`

- SYMPTOM: **Clear ‹marker›** reported success (pill gone, no failed-write count, Diagnostics logging
  `field System.Tags updated`) and the tag was still on the item after a reload. Applying a tag
  worked, so the write path itself was plainly reaching Azure DevOps.
- DO NOT re-diagnose this as a rev/412 problem: there is no failure to find. ADO answers `HTTP 200`.
- DO NOT chase the VALUE either. It is right: `withoutWorkItemTag` keeps every other tag and drops
  only the marker. The first guess — that an empty string does not clear the field — is wrong, and it
  cannot explain a removal failing while ONE tag is left, which is the case that proves the point.
- ROOT CAUSE: the patch op. Azure DevOps treats `{ op: "add", path: "/fields/System.Tags" }` as
  **append**, so writing the shortened list merges it back into the tags already there and removes
  nothing. Microsoft's own `terraform-provider-azuredevops` says the same: `expandTags(..., Add)` on
  create, `expandTags(..., Replace)` on update.
- FIX / RULE: `updateWorkItemFieldInPage` sends `replace` when `baseValue` names a non-empty current
  value, and `add` only when there is nothing to replace (`replace` needs an existing value).
- There is NO per-tag operation. `System.Tags` is one semicolon-separated string, so every write
  rewrites the whole field and `remove` clears ALL tags, not one. Other people's tags are preserved
  by the VALUE we compute, and protected by the `test /rev` guard plus the `baseValue` rebase check —
  a concurrent tag edit bumps the rev and is refused rather than overwritten.

## An `@`-mention in a MARKER reason never resolved (it is the comment's FORMAT)

- SYMPTOM: a `[BLOCKED]` comment written from the board showed `@<ca16a18e-…>` instead of the person,
  in the extension's notes popup AND in ADO's own discussion. `"mentions": []` — nobody notified.
  A note added under the item, with the same token, resolved perfectly.
- ROOT CAUSE: a marker reason does not go through the comments API. It rides in the tag patch as
  `System.History`, which defaults to **HTML**, and Azure DevOps HTML-ENCODES what it is given there.
- READ THE STORED COMMENT BEFORE THEORISING. `GET .../workItems/{id}/comments?$expand=renderedText`
  showed the two side by side and settled it in one request:
  | | marker reason | note under the item |
  | `format` | `html` | `markdown` |
  | `text` | `[BLOCKED] &lt;a href=&quot;#&quot; …&gt;@Name&lt;/a&gt;` | `@<guid> …` |
  | `renderedText` | the same escaped text | `<p><a data-vss-mention=…>` |
- The `&quot;` is the tell: the extension escapes `& < >` and never quotes, so a quote-escaped value
  is ADO's own encoding — proof the field rejected the markup rather than that we mangled it.
- WRONG TURN, DO NOT REPEAT: writing the mention as ADO's rich-text anchor
  (`<a href="#" data-vss-mention="version:2.0,{guid}">@Name</a>`). An HTML-format comment does not
  accept it from a patch — ADO encodes the whole anchor and stores it as visible markup.
- FIX: the patch adds `/multilineFieldsFormat/System.History` = `Markdown` alongside the comment, so
  it stores in the same format a discussion note does and takes the same `@<guid>` token. No escaping
  is needed or wanted — a Markdown field stores its source verbatim.
- Verified against the live org with `?validateOnly=true`, which checks a patch WITHOUT saving it —
  the safe way to ask ADO whether it accepts an op.

## An editor's text went INVISIBLE: a layer measured while the control was detached

- SYMPTOM: every note and description editor showed an empty box. The text was there — selecting it
  made it appear (Chromium's `::selection` overrides a transparent colour), which is the giveaway
  that the field's own glyphs were hidden on purpose and whatever was meant to replace them was not
  drawing.
- ROOT CAUSE: a highlight layer laid over the field to colour `@`-mentions took its size from
  `offsetWidth`/`offsetHeight` and its metrics from `getComputedStyle`. **A `TextEditor` is built
  DETACHED and mounted by its caller**, so at build time every measurement is 0 and the computed
  style is empty — the layer was sized to nothing, and `overflow:hidden` did the rest.
- RULE: a control here may not measure itself while it is being built. Stretch a layer with `inset`
  and share LITERAL metrics with the field (`FIELD_TEXT_STYLE`) instead of copying computed ones.
- Do not hide the field's own text either. Painting the glyphs on a layer makes every character
  depend on that layer landing exactly right; drawing BEHIND the field (a background wash) fails
  visibly-but-harmlessly instead of hiding everything. Bold is out for the same reason: bold glyphs
  are wider, so the field would wrap differently from the run painted over it.
- REPRODUCING THIS WITHOUT THE BROWSER: jsdom has no layout, so no unit test can catch it. A tiny
  static page that builds the same DOM **detached and appends it afterwards**, served over
  `http://127.0.0.1` (the browser tool refuses `file:`), reproduces it and proves the fix in one
  screenshot.

## "New notes" emptied the board: a STALE service worker, then a half-migrated API

Two independent faults with the identical symptom (pill lights, board goes blank). Both are worth
knowing, and the FIRST one is the trap that costs the most time.

### 1. The background worker keeps running the OLD bundle after `pnpm build`

- SYMPTOM: `Note-activity read failed … the background worker did not handle the request` in
  Diagnostics, then `New notes filter settled: known=0, failed=46`. Earlier in the same log the same
  board had logged `known=46, failed=0` — i.e. it worked, then stopped.
- ROOT CAUSE: the content script was running the NEW bundle (it sent
  `awesomeado:read-note-activity`), while the service worker was still the pre-refactor build with no
  listener for that type. `chrome.runtime.sendMessage` then resolves **`undefined`**, which is
  indistinguishable from a network fault unless you name it — hence `UNHANDLED_BY_WORKER` in
  `common/browser/workerReply.ts`.
- FIX / RULE: **`pnpm build` rewrites `dist/`, but an already-registered MV3 service worker keeps
  serving its old bundle. Reloading the ADO tab is NOT enough — press Reload on the extension card
  (`edge://extensions`) whenever a message contract changes, then hard-reload the tab.** A content
  script and a worker from different builds is the default state after a rebuild, not an edge case.
- DIAGNOSIS RECIPE: dump the log from the **service worker** console (extensions page → "service
  worker"), where `chrome.storage.local` is reachable:
  ```js
  ((await chrome.storage.local.get("diagnostics.log"))["diagnostics.log"] || [])
    .filter((e) => /new notes|note.?activity/i.test(e.message))
    .map(
      (e) =>
        `${new Date(e.timestamp).toISOString().slice(11, 19)} [${e.level}] ${e.source}: ${e.message}`,
    );
  ```
  A `New notes filter: reading N…` line with NO matching `Note-activity read requested…` from
  `background` means the message never reached the worker — i.e. this fault.

### 2. `pnpm build` does NOT typecheck, so a half-migrated API ships silently

- The same refactor rewrote `RecentNotesIndex` onto the bulk `INoteActivityReader` (ADR-048) and
  changed three signatures — `new RecentNotesIndex(reader, logger)` (was `(loader, logger, onSettled)`),
  `ensureProbed(root)` (was `(root, sinceIso)`), `hasRecentNote(item, sinceMs)` (was `(item)`) — but
  the call sites in `ProjectTrackingView.ts` were never updated. JavaScript accepts all three: extra
  arguments are dropped, and the missing `sinceMs` becomes `undefined`, so `newestNoteAt >= undefined`
  is **always false** and no item can ever match.
- `pnpm build` is esbuild: it strips types and **never type-checks**. `pnpm typecheck` reported all
  four errors instantly. **After changing any signature, run focused tests plus `pnpm typecheck`
  BEFORE loading `dist/` — a green build proves nothing about call-site agreement. Run the full gate
  once at final handoff.**
- LESSON: when a filter shows nothing, suspect the predicate's INPUTS before its logic.
  `x >= undefined`, `x > null` and `Set.has(undefined)` all turn a narrowing predicate into "hide
  everything" without throwing.

### What was NOT wrong (do not re-investigate)

Verified live against `o365exchange.visualstudio.com`: `System.CommentCount` IS returned by
`_apis/wit/workitemsbatch` with an explicit `fields` list (so `TrackedWorkItem.noteCount` is sound);
`comments?$top=1&order=desc` DOES return the newest comment (ADO also defaults to newest-first); and
the injected `fetchNoteActivityInPage` serializes clean — the build sets neither `minify` nor
`keepNames`, so no `__name` wrapper leaks into the MAIN world.

## `ConnectionData` is PREVIEW-ONLY — a released api-version made every note read-only

- SYMPTOM: on the Project Tracking board, the author's name on your OWN note was never clickable, so
  no note could be corrected. Nothing in Diagnostics said why.
- ROOT CAUSE: `buildWorkItemNotesUrls` pinned `_apis/ConnectionData` to `ADO_API_VERSION` (`7.1`).
  ADO serves that resource under **preview versions only** and answers a released one with
  `400 VssInvalidPreviewVersionException` ("use a preview version for such requests"). Verified live
  against `o365exchange.visualstudio.com`: `5.0`, `6.0`, `7.0`, `7.1` all 400; **no** api-version,
  `1.0`, `6.0-preview`, `7.1-preview`, `7.1-preview.1` and `7.2-preview` all 200. Now pinned to
  `ADO_CONNECTION_DATA_API_VERSION` (`7.1-preview.1`).
- WHY IT WAS INVISIBLE: the 400 body is ADO's error envelope (`$id, innerException, message,
typeName, typeKey, errorCode, eventId`) — valid JSON with no `authenticatedUser`, so
  `parseCurrentUser` returned `null`, which is the SAME result as "nobody is signed in". Worse,
  `fetchWorkItemNotesInPage` kept only the connection BODY and threw the status away, so the failing
  call left no trace. `RawWorkItemNotes` now carries `connectionStatus` / `connectionFailure` and the
  loader logs an error when the identity read fails. **A read whose failure is degraded rather than
  surfaced must still report its own outcome** (AGENTS.md §9).
- The identity MATCHING was never the problem: a live probe showed `createdBy.id ===
authenticatedUser.id`, `uniqueName === properties.Account.$value`, and `authenticatedUser.id ===
authorizedUser.id`. `isOwnNote` is correct as written — do not "fix" it.
- `createdBy` on a comment carries `displayName,url,_links,id,uniqueName,imageUrl,descriptor`.
- PROBE: `ado-probe/note-identity-probe.js` — paste into the console of an ADO tab; it prints every
  identity source's status/error verbatim and a per-author table of which handles match. Two traps
  when writing such a probe: path segments arrive **already URL-encoded** (`O365%20Core`), so decode
  before re-encoding or the request 404s; and never discard a non-2xx body — ADO's `message` names
  the versions it will accept, which is the whole answer.

## A new setting needs THREE edits in `BrowserSyncSettingsStore`, or it silently never saves

- `markerTags` shipped as a real `ExtensionSettings` field with a normalizer, a UI, and a
  `store.write({ markerTags })` call — but it was never added to `SETTING_KEYS`,
  `SETTING_WRITE_MAP`, or `projectSettings`. `write` skips a name it has no key for, so the promise
  RESOLVED, the UI reported success, and the value was gone on the next read. Nothing logged,
  because `write` only logs the settings it actually wrote.
- Adding a setting therefore means all four of: the `ExtensionSettings` field + normalizer, a
  `settings.<name>` key in `SETTING_KEYS`, a `SETTING_WRITE_MAP` row, and a line in
  `projectSettings`. Miss any of the last three and the setting is write-only fiction.
- Watch for this shape generally: a table-driven writer that silently ignores unknown keys turns a
  missing registration into a success-reporting no-op.

## Never persist a whole section by re-scraping its DOM on every edit

- `MarkerTagsController` used to answer every `change` by re-reading all eight inputs and writing the
  full `markerTags` map. That makes each save only as trustworthy as the ENTIRE form's current DOM:
  one perturbed control (a value the browser restored into the wrong input on session restore, a row
  still showing pre-import values because nothing re-rendered after an import) is written under a
  NEIGHBOURING key and silently replaces a value the user never touched. The failure is invisible —
  the write succeeds and the status line says "saved".
- Fix pattern: persist a **targeted patch**. The edited control names its own record (its row's
  `data-marker`) and its own field (its `data-role`); every other record is carried over from the
  last accepted snapshot, never re-read. A stray DOM value can then only ever affect its own field.
- Reproduction technique worth reusing: copy `dist/options/*` to a scratch folder, insert a small
  `chrome.*` shim script (in-memory `storage.sync`/`local` backed by `localStorage` so a reload
  survives) before `options.js`, serve it over `http://127.0.0.1`, and drive it with the browser
  tools. `file://` is blocked by the browser tool. That runs the REAL built page end to end without
  packaging or signing anything.
- Still open (reproduced, not yet fixed): after an **import**, the options page's Azure DevOps tab is
  not re-rendered — storage holds the imported values while the fields still show the old ones, so
  the next edit in that tab writes stale values back over the import.

## A page section that "loads once" must be told when its store is replaced from outside

- Options-page controllers split into two kinds: those that SUBSCRIBE (`OptionsController`,
  `ConfigurationBannerController`, `DiagnosticsController` — they call `store.observe`) and those
  that READ ONCE at load and then treat their own DOM / in-memory map as the working copy
  (`AzureDevOpsController`, `QueryBindingsController`). Only the first kind follows a configuration
  file **import**; the second kept showing the configuration the file had just replaced until the tab
  was closed and re-opened, and its next save wrote those stale values back over the import.
- Fix: `SettingsTransferController` takes an `onImported` callback and fires it after both stores are
  written; `src/options/index.ts` collects a `reloadAfterImport` list that each read-once controller
  registers with, calling its new `reload()`. Any future read-once section must register there too.
- The reverse trap also exists: do not "fix" this by making every section subscribe. A form that
  re-renders under the user's fingers on every synced change would discard half-typed input.

## Ordering + resolved-window on the Project Tracking board

- Sort keys must be FETCHED. `orderItems` needs `importance`, so `TRACKING_FIELDS` now asks ADO for
  `Microsoft.VSTS.Common.StackRank` (hydrated to `TrackedWorkItem.importance`) and
  `Microsoft.VSTS.Common.StateChangeDate` (hydrated to `stateChangeDate`). Only request stock
  process-template fields: `workitemsbatch` fails the whole page for a field the org does not define.
- "Missing rank" sentinel is `UNRANKED_IMPORTANCE = Number.MAX_SAFE_INTEGER`, deliberately FINITE.
  The importance comparator subtracts, and `Infinity - Infinity` is `NaN` — a `NaN` comparator result
  silently scrambles the sort instead of leaving the tied pair alone.
- "Resolved" is a POSITION, not a state name: `completedColumnOrdinal(boardColumns)` =
  `length - 2`, i.e. the column before the abandoned bucket (Removed). Reject a negative ordinal —
  `boardColumnOrdinal` also answers `-1` for an unmapped status, so a short board would otherwise
  read every unmapped item as finished.
- The Done-only header filter is the explicit way to inspect ALL completed work, so it bypasses the
  normal hide-after-N-days cutoff. It still identifies completion through
  `workItemBoardColumnOrdinal`, which follows every ADO state in the type's completed-column mapping;
  never compare `System.State` with one hard-coded state name in a view.
- The hide-after-N-days age is measured from `stateChangeDate`, NOT `changedDate`: a comment or a
  re-tag must not put finished work back on the board. An item with no state-change date is never
  aged out, and an ancestor survives while any descendant is still visible (`isVisibleUnderFilter`
  already recurses), which is what keeps a done parent over unfinished children.
- The filter and the ordering are applied in BOTH `renderTree` and `createMinorChildrenBadge`, so the
  rollup's `completed / total` chip can never disagree with the rows the board is showing.
- Adding a required field to `TrackedWorkItem` breaks every object-literal fixture. Run `pnpm typecheck`
  first and fix exactly the files it lists.

## TF400486 on a drag-reorder is NOT a concurrency problem (ADR-042)

- SYMPTOM: dropping a row logs `order HTTP 400: TF400486: Unable to complete the operation because you
or another user has modified, removed, or re-parented items, or you are trying to reorder an item
outside of its immediate parent.` — every single time, for the same item, with an unchanged `rev`.
- DO NOT chase a stale `rev`. The failing call is `_apis/work/workitemsorder`, and the order request
  carries **no rev at all** (only `{ ids, parentId, previousId, nextId }`). If the log says
  `stage: "order"`, revisions are irrelevant. A rev problem would fail at the `reparent` stage instead.
- ROOT CAUSE: that endpoint only ranks items that already hold a position on the **team's backlog**.
  Two things put an item outside it, both permanent: an empty `Microsoft.VSTS.Common.StackRank` (never
  ranked — common for Features here), and a parent of the item's own category (story→story,
  feature→feature), which Azure Boards
  [documents as not orderable](https://learn.microsoft.com/azure/devops/boards/backlogs/resolve-backlog-reorder-issues).
- FIX (ADR-042): `common/ado/rankFallback` writes `IMPORTANCE_FIELD` directly when the order stage is
  refused. Same approach as the team's PowerShell tracker at
  `…/ESP-MiddleTier-Team/.tools/ADO/View-ProjectTracking` (`Set-ProjectTrackingOrderByRank`), which hit
  and solved this first — check it when an ADO write behaves oddly, it is a working reference.
- Reading the log: the content side logs the raw ADO sentence and then `explainReorderRefusal`'s
  plain-English line; the background logs which items were re-ranked and whether the level was
  renumbered. If a drop "worked" but the row jumped somewhere odd, look for `renumbered` there.
- Reordering DOES bump `System.Rev` (the rank is a field on the item) but the order API never reports
  the new rev — so never treat a post-move cached rev as authoritative. The worker now re-reads it
  (`readWorkItemRevInPage`); see "A reorder left the board's rev behind too" above.

## Terminology (per developer, use consistently)

- "Status" / "State" (of an item) = the APPLICATION board-column label (In Queue/In Progress/Waiting/
  Done/Removed) that the item is mapped onto. This is what the UI DISPLAYS.
- BOARD COLUMNS ARE A FIXED SET of `BOARD_COLUMN_COUNT` (5): `DEFAULT_BOARD_COLUMNS` = In Queue/In
  Progress/Waiting/Done/Removed. Titles are RENAME-ONLY (no add/remove). `normalizeBoardColumns`
  positionally coerces stored value to exactly 5 (keeps stored title per index, else default; a
  case-insensitive collision with an earlier index falls back to that index's default).
  `MAX_BOARD_COLUMNS` + add/delete-column UI were REMOVED. `isAdoConfigured` no longer checks
  `boardColumns` (always present). `StatusBadge` returns a `StatusBadgeHandle` with
  `setStatus(state, ordinal)` so a committed move re-tints in place (`applyColors` extracted).
- "ADO State" / "ADO Status" = the raw `System.State` value from Azure DevOps. Mapped onto a board
  column via `TrackedTypeColumn.states[]`; `states[0]` is the PRIMARY ADO state written back for a
  column.
- `StatusBadge` control DISPLAYS the mapped column (Status), NOT the raw ADO State. `onChange` writes
  the chosen column's primary ADO State.

## RULE: every enhanced-view control follows the resolved AwesomeADO theme (ADR-034 / systemPatterns #13)

- NON-NEGOTIABLE. Every fixed presentation or semantic color belongs to the complete contract in
  `common/view-common/themes`; consumers use `var(--role)` without literal color fallbacks. Runtime
  ADO metadata colors and generated tag hues remain data, while their fixed blend endpoints and
  framing are theme roles. Status colors are muted ordinal roles. Decorative guides use theme roles.
  Reusable theme-aware controls live in `src/common/view-common/control/<Control>/` (sole DOM allowed
  under `common/`, AGENTS.md §11).

## Extension themes are standalone; Follow ADO resolves only to Dark or Light

- `src/common/view-common/themes` owns a complete CSS-variable contract plus one independent file for
  Dark, Light, and Blue. `themes.ts` is the only registry; `Theme`/`THEMES`, the options selector, and
  both rendering surfaces derive from it. Adding a theme means one definition plus one registry entry.
- `resolveTheme("auto", adoTheme)` maps only to Dark or Light (Dark if detection is unavailable).
  Blue is always manual. Both Options and `EnhancedViewSurface` pin every color from the resolved
  definition; Follow ADO never clears tokens or inherits ADO's arbitrary palette.
- `EnhancedViewSurface.applyTheme(theme)` pins the variables on the HOST overlay element so they win
  for the view subtree only; ADO's surviving chrome keeps ADO's own theme. `applyThemeToHost()` is
  re-called from `ensureHost()`
  every mount because cssText (`HOST_OVERLAY_CSS`) is only assigned on host CREATE, so a re-attach
  after ADO redraws would otherwise lose the custom props. host bg = `var(--background-color)`
  resolves to the pinned value on the same element. `QueryPageController.applySettings` forwards
  `settings.theme` via `surface.applyTheme(theme)` EVERY settings change (a theme flip re-themes the
  open view WITHOUT rebuild; `applyTheme` does not touch signature/DOM). Test surface spies MUST add
  `applyTheme: vi.fn()`.
- CSS custom properties DO NOT reach browser-drawn widgets (native `<input type=date>` calendar popup
  - its indicator glyph, scrollbars): those read `color-scheme`. `applyThemeToHost()` therefore ALSO
    sets the resolved definition's `colorScheme` on the host (inherited by the whole subtree).
    Without it a dark view opened a stark WHITE calendar. Corollary: never style a
    control from a token the view does NOT pin (`--input-background` painted the ETA date field white
    under a pinned dark theme over a light ADO page) — use `transparent` over the popup's themed surface.
- Scope decision: `BindingMenu`/`BindingButton` (ADO top bar) intentionally still follow ADO (they
  live in ADO's header context). Only the enhanced-view overlay + its controls take the extension theme.

## Layer convention (views feature)

- ADO field definitions + the normalized work-item data model (decoupled from raw ADO JSON) live in
  `src/common/ado`. `src/common/view-common` = common view UX (menus, reusable components) + the
  `ViewType`/`EnhancedView` contracts — NEVER ADO data shapes/fields. Common core fields: id, rev,
  type, title, state, assignedTo, iteration, rank/importance, eta, parent/child ids; per-view extra
  fields grow as views are implemented. Recorded in `.agents/memory-bank/systemPatterns.md`.

## Pasted images missing from notes / descriptions

- SYMPTOM: an expanded note showed an empty box where a screenshot should be; the rendered DOM was
  `<img alt="Image" style="max-width:100%;height:auto">` — the element survived, the `src` did not.
- CAUSE: Azure DevOps' rendered rich text (`renderedText`, and HTML descriptions) refers to an
  embedded attachment by its **bare GUID** — `src="4f76001f-…-b3a3f54e9a73?fileName=image.png"`, with
  no host, no collection and no `_apis` path. `sanitizeRichText` accepted a source only if it already
  matched `^(https?:|data:image/)`, so every pasted image failed and the attribute was dropped
  silently (the sanitizer has no logger).
- TRAP: resolving that reference as an ordinary relative URL is NOT enough. ADO's SPA pins
  `<base href="/">`, so `doc.baseURI` is the bare origin — you get `{origin}/{guid}` (404), and on
  `dev.azure.com` you also lose the organization path segment. Resolve against
  `doc.defaultView.location.href`, and turn a bare GUID into the REST request ADO itself makes:
  `{collectionBase}/_apis/wit/attachments/{guid}?fileName=…&api-version=7.1` (`buildAdoAttachmentUrl`,
  `src/common/ado/adoAttachment.ts`). Org-scoped, because attachment ids are org-unique and an
  org-level page has no project. KEEP `fileName` — it is what makes ADO answer with an image
  content type instead of an opaque download.
- The scheme check must run on the RESULT of resolution, otherwise `javascript:` sneaks back in.
- FOLLOW-UP (notes only): descriptions were fixed by the above but **notes still showed an empty
  box**. A comment is rendered from ADO's own `renderedText`, and ADO there hands back the bare
  reference ALREADY JOINED TO THE ORIGIN —
  `<img src="https://{org}.visualstudio.com/{guid}?fileName=image.png">`. That is the same dead
  `{origin}/{guid}` URL wearing a host name, so `buildAdoAttachmentUrl` (which only matched a BARE
  id) declined it and the sanitizer passed it through untouched. A description carries the bare id
  because it arrives unrendered — which is exactly why the two behaved differently.
- `buildAdoAttachmentUrl` now also accepts a resolved URL whose LAST PATH SEGMENT is an attachment
  GUID, rebuilding it as the REST request. Guarded two ways so a correct URL is never rewritten: a
  path containing an ADO area token (`/_apis`, `/_queries/query/{guid}`, …) is refused, and so is a
  host that is not a supported ADO host.
- DIAGNOSING THIS: read the rendered `<img src>` off the page. `{origin}/{guid}` (no `_apis`) means
  the reference was never recognized; `{origin}/{path}/{guid}` means it was resolved relatively
  against the page; `_apis/wit/attachments/…` means the URL is right and the problem is the response
  (a missing `fileName` returns an opaque download rather than an image).
- The old PowerShell tool needed an `/api/attachment` bearer-token proxy for the same images ONLY
  because it rendered on `http://localhost` — cross-origin, no ADO session. This extension renders
  inside the ADO page, so once the URL is right the browser sends the session itself.

## Extension icon / injected button image

- Canonical icon source: `src/icons/icon.svg` (blue circle + work-item card + green check + gold sparkle).
- Manifest `icons` and `action.default_icon` MUST be raster PNG — Chrome/Edge do NOT accept SVG there.
  PNGs (16/32/48/128) live in `src/icons/` and are regenerated FROM icon.svg with `@resvg/resvg-js`
  (fitTo width). Generate in a throwaway temp project so the repo `package.json`/lockfile stay clean.
- `build.mjs` `copyStatic` already copies `src/icons/* -> dist/icons/` when the folder exists.
- The content-script `BindingButton` renders an `<img>` whose src is
  `chrome.runtime.getURL("icons/icon.svg")`. icon.svg is listed in manifest `web_accessible_resources`
  (matched to the ADO hosts). Content-script loads of web-accessible resources bypass the ADO page CSP,
  so no data-URI/inline-SVG needed.
- `BindingButton` stays chrome-free: the icon URL + label are injected by the composition root
  (`src/content/index.ts`). label is used as title/aria-label/alt, not visible text.
- `BindingButton` PLACEMENT (current): prepend into ADO's top-bar command menubar so it groups with
  ADO's native command icons AND shares the container that paints the header's bottom hairline.
  `findMenubar` = `headerRow.querySelector('.region-header-menubar,[role="menubar"]')` scoped to
  `findSearchBox().closest('[role="navigation"]').parentElement`, else global. Fallbacks: after the
  nav region ending with the search box, then fixed top-right overlay.
- CRITICAL "interrupted line" bug: each header section (region-header nav AND region-header-menubar)
  paints its OWN 1px bottom divider via `box-shadow: rgba(255,255,255,0.08) 0 1px 0 0` (dark theme).
  A button inserted as a BARE header-row child BETWEEN nav and menubar is shorter (32px vs 48px row,
  centered) and carries no line, leaving a horizontal GAP in that continuous underline. FIX = put
  the button INSIDE the menubar (the container draws the line across the full width incl. our button)
  — do NOT try to replicate the hairline (its color is theme-specific). Verified live: parent becomes
  `role="menubar"` region-header-menubar, button is firstElementChild, x~~774 y~~8 32x32, line unbroken.
- `findSearchBox` tries `[role="search"]` (div.flex-cell.search "Project-wide search"), then
  `input[aria-label^="Search" i]` / `input[placeholder^="Search" i]` (#l1-search-input). Do NOT insert
  next to the search box itself — ADO wraps it in `.expandable-search-header` sized to the input, so a
  sibling gets squeezed ON TOP of the input.
- STYLE like ADO's native command buttons (bolt-button bolt-icon-button subtle): 32px square,
  padding ~6-8px, border-radius:2px (NOT 50%/circle), transparent bg, NO drop-shadow, subtle hover.
  Native icons are MONOCHROME (currentColor, white on dark theme); our brand icon stays COLORED so
  it visibly stands out among them — flattening it to monochrome would need a new line-glyph asset.
- `styleAsInline`: flex:0 0 auto; align-self:center; margin:0 (flush with native buttons). Overlay
  fallback (`styleAsOverlay`) floats top-right and OVERLAPS the profile avatar when the search box
  is not ready at `show()` time. The observer must therefore promote a still-connected overlay into
  the navigation/menubar when those anchors appear; watching only for a disconnected button leaves
  the fallback over the avatar indefinitely. Both placements stay outside `[role="main"]` so they
  survive Enhanced View blanking.
- CRITICAL: ADO re-renders its header (framework/Bolt tree) DURING and shortly after load and
  silently DROPS foreign injected nodes. A one-time insertion INTERMITTENTLY disappears ("button
  does not show up"). Fix = MutationObserver (`keepPlaced`) on `doc.documentElement`
  `{childList,subtree}` that re-runs `place(button)` when the button is disconnected OR when a better
  late-rendered anchor is available. `hide()` must `observer.disconnect()` FIRST. Tests:
  `afterEach(button.hide())` to stop observers leaking across tests + `flushMutations = setTimeout(0)`
  to let MO callbacks run.
- BUTTON OPENS A POPUP MENU (not a direct options jump). Button shows on ANY single-query route
  (bound OR unbound), hidden elsewhere. Click toggles `src/content/BindingMenu.ts` (transient popup,
  position:fixed, z-index 2147483647, right-edge aligned to button, top=rect.bottom+4). Menu dismiss:
  outside pointerdown (capture; IGNORES clicks on anchor so the button's own handler toggles without a
  close/reopen race), Escape, resize/scroll reposition. No persistence observer (unlike the button).
- `BindingButton.show(onClick)` passes the button element as the anchor: `show((anchor)=>...)`.
- `QueryBindingController`: ctor (button, menu, actions: `QueryMenuActions`, url, overrides:
  `IActiveViewOverrides`, logger). Actions injected at composition root (Dependency Inversion):
  `openOptions` (sends `OPEN_OPTIONS_MESSAGE`), `enableEnhancedView(queryId)` (sends
  `OPEN_BINDING_SETTINGS_MESSAGE`), `disableEnhancedView` (`store.unbind`), `setActiveView(queryId, active)`
  = SESSION-ONLY now (writes the in-memory override + nudges the page controller, NO store write).
  Controller closes menu on navigate & `applyBindings` (stale-close). Menu model: UNBOUND=[Options,
  Enable Enhanced View]; BOUND=[<bound view label> (check if active enhanced), Standard View (check
  if active standard), separator, Options, Disable Enhanced View]. Check mark = `resolveActiveView(
overrides.get(queryId), defaultEnhanced)`. View label via `getViewType(view)?.label ?? raw id`.
- VIEW SWITCH IS EPHEMERAL (session-only) — the fix for "switch is wrongly remembered across browser
  reopen". `QueryBinding` has NO `active` field (REMOVED); nothing per-query is persisted about which
  view shows. Which view a bound query shows on load is driven SOLELY by the global
  `settings.defaultView` ("enhanced"|"original"). The top-bar menu's Standard/Enhanced switch updates
  an IN-MEMORY, device-local override in `src/content/active-view/` (`SessionActiveViewOverrides`
  implements `IActiveViewOverrides { get(queryId):ActiveView|undefined }`; `SessionActiveViewOverrides`
  also has `set(queryId,active)`). Content script is re-injected on every full page load so the Map
  resets → reopening the browser returns every query to the configured default. Constructed ONCE at the
  content composition root (`content/index.ts`) and passed (as read-only `IActiveViewOverrides`) into
  BOTH `QueryPageController` and `QueryBindingController`. Menu action:
  `sessionActiveViews.set(queryId, active)` then `controller.applyActiveViewOverride()` (public method →
  `this.refresh()`) to re-render the page in place; the menu re-reads the override live on next open
  (`BindingMenu` auto-closes on selection).
- `resolveActiveView(override, defaultEnhanced)` = `override ?? (defaultEnhanced ? "enhanced":"standard")`.
  `ActiveView`="enhanced"|"standard" (in-session presentation); `DefaultView`="original"|"enhanced" (the
  synced global setting). `normalizeBindings` DROPS a legacy `active` left by an older build (silently,
  forward/back compatible). `IQueryBindingStore` has NO `setActiveView` anymore (REMOVED from interface +
  `BrowserSyncQueryBindingStore`); it has `unbind(queryId)` (read-modify-write, no-op if absent).
  `QueryPageController.decide()` on a bound query: `resolveActiveView(overrides.get(queryId),
settings.defaultView==="enhanced")`; unbound → not enhanced. `content/index.ts` feeds the binding
  snapshot to BOTH `bindingController.applyBindings` AND `queryPageController.applyBindings`.
- Live-debugging an authed ADO extension: the MCP Playwright browser has NO extension loaded. Launch
  Edge with `--remote-debugging-port=9222 --user-data-dir=<fresh> --load-extension=<ABS path to dist>`
  (relative path is resolved vs Edge CWD, not repo!). If Edge already runs, a plain msedge launch
  joins the existing process and the port never binds — use a distinct user-data-dir. Corp device SSO
  auto-authenticates a fresh Edge profile. Then a zero-dep Node script (global fetch + WebSocket)
  hits `http://127.0.0.1:9222/json/list`, opens the tab's webSocketDebuggerUrl, and drives CDP
  (Runtime.enable/evaluate, Page.captureScreenshot). Retry the initial fetch ~30s for cold start.

## Options page hangs in debug mode (spinner forever, dark bg, no controls, no console error)

- NOT a page-JS bug. `options.html` is static; only sub-resource is a classic body-end
  `options.js` (IIFE, synchronous bootstrap, init voided) — so the `load` event can only hang
  if the resource never fetches/runs, not from any hanging promise.
- Cause: VS Code browser debugger launch configs (`type: msedge`/`chrome` in `.vscode/launch.json`)
  set `waitForDebuggerOnStart` on every new target. The options tab is opened PROGRAMMATICALLY by
  the service worker (`chrome.tabs.create` in `src/background/index.ts`, triggered by the content
  script binding button). js-debug intermittently fails to release that child target, so the tab
  sits paused: throbber spins, Chrome paints only the default dark bg, script never runs, no error.
- Fingerprint match: only in debug mode, refresh re-enters the pause, self-heals after js-debug
  attaches/times out ("goes away after a while"), recurs "every time a thing is added to the store"
  because that flow is what opens the tab via the SW.
- Proof it's the debugger, not code: the identical SW `chrome.tabs.create` flow loads in ~250ms
  when the browser is launched WITHOUT the debugger (verified via Playwright, real unpacked ext).
- Fix/workflow: for manual/visual testing launch the browser WITHOUT js-debug. Added tasks
  "Run: Extension (Edge, no debugger)" / "(Chrome for Testing, no debugger)" that `Start-Process` the
  browser with `--load-extension=dist` + `--remote-debugging-port=9222/9223`.
- CRITICAL race (caused a recurring "Unable to attach to browser"): `Start-Process` returns
  IMMEDIATELY, so a preLaunchTask that only launches the browser lets js-debug fire the attach
  BEFORE Edge/Chrome cold-starts and binds the CDP port (~6s). Browser `attach` configs do NOT
  meaningfully poll, so they fail instantly. FIX: the no-debugger tasks first probe
  `http://127.0.0.1:9222(9223)/json/version` (reuse an already-listening browser, exit 0), else
  `Start-Process` THEN poll the same URL (Invoke-WebRequest, 300ms loop, 30s deadline) and only exit
  once the endpoint answers ("CDP ready on 9222", exit 0; else print an ERROR hint + exit 1). VS
  Code waits for the non-background preLaunchTask to finish, so the port is guaranteed live before
  the attach connects.
- Breakpoints without the pause: the ONLY launch.json configs are now the two `attach` configs
  "Run/Debug Extension (Edge)" (port 9222) / "Run/Debug Extension (Chrome for Testing)" (port 9223),
  each with `preLaunchTask` = the matching "Run: Extension (…, no debugger)" task + `timeout:30000`.
  A single F5/Ctrl-F5 builds, `Start-Process` launches the browser (port bound, no SW pause), then
  attaches. webRoot=dist; esbuild dev builds emit linked source maps so `.ts` breakpoints bind.
- The old `request:launch` configs ("Debug Extension (Edge)"/"(Chrome for Testing)") were DELETED:
  they were FIRST in the list (Ctrl+F5 default when nothing is explicitly selected), and js-debug's
  own browser launch hands off to any existing Edge process -> fails to bind its port -> "Unable to
  launch browser: Unable to attach to browser". They also gated/paused SW-opened tabs. Do NOT
  reintroduce a browser `request:launch` config.
- "Unable to launch browser: Unable to attach to browser" on Ctrl-F5 = either (a, historic) a
  `request:launch` browser config was the selected/default config (now removed), or (b) an `attach`
  config with NOTHING listening on its port (task not run first). Root fix: attach-only configs that
  are self-sufficient via preLaunchTask. If a stale prior Edge still holds port 9222, close it or
  delete `.debug-profiles/edge-nodebug` and retry. Verified: the task's launch+poll binds 9222 from a
  clean state AND reuses it when Edge is already running.
- This fix REGRESSED once because `.vscode/launch.json` + `.vscode/tasks.json` were only ever edited
  in the working tree and never committed (`git log` showed just the scaffold commit), so the files
  reverted to the broken `request:launch` + poll-less-`Start-Process` shape. COMMIT both files after
  touching them — the debug workflow is repo knowledge, not local scratch.

## Single-source-of-truth abstractions (post deep-review refactor)

- `observeStorageKeys` (`src/common/browser/observeStorageKeys.ts`) = THE storage observe race
  protocol (subscribe-before-read, revision-guarded initial read). BOTH `BrowserSyncSettingsStore` and
  `BrowserSyncQueryBindingStore` delegate `observe()` to it. Do NOT reinline the loop in a store.
- `AdoHost` (`src/common/navigation/AdoHost.ts`) = THE ADO host decision: `isSupportedAdoHost`
  (anchored `.visualstudio.com` suffix — rejects fake.visualstudio.com.evil.com; keep anchored),
  `VISUAL_STUDIO_SUFFIX`, `ADO_HOST_MATCH_PATTERNS` (mirrored by manifest
  content_scripts/host_permissions/web_accessible; pinned by `AdoHost.test.ts`), and
  `parseSupportedAdoUrl(raw)` (valid-URL + host guard preamble). `AdoQueryRoute` and `AdoContext` both
  call `parseSupportedAdoUrl` — do NOT re-write `new URL(...)+isSupportedAdoHost` inline.
- `requestFromTab` (`src/common/browser/requestFromTab.ts`) = THE best-effort tab sendMessage
  round-trip used by `ChromeAdoTabReader` (theme). NOTE:
  `ChromeAdoQueryTabsReader`/`IAdoQueryTabsReader` + the `ADO_QUERY_NAME_REQUEST` message plumbing +
  `AdoQueryTab` were REMOVED when the Query Bindings options mode stopped scanning open tabs (see next
  bullet). `detectAdoQueryName` (content probe) survives — it now feeds enableEnhancedView's
  `OPEN_BINDING_SETTINGS_MESSAGE` only.
- `BrowserSyncQueryBindingStore` owns ALL bindings-map read-modify-write (bind/unbind/replaceAll);
  callers forward intent, never RMW the map themselves. (`setActiveView` was REMOVED — view switching
  is now session-only in `content/active-view`, never persisted.) `replaceAll` = wholesale replace
  (`normalizeBindings` first, single set) used by config import — does NOT merge.
- `defaultEnhanced` in `QueryBindingController` derives from `DEFAULT_SETTINGS.defaultView` (not hardcoded).

## options.html `hidden` attribute gotcha

- Toggling `element.hidden` in the options controllers is INERT for any element that also has an
  author `display` rule (e.g. `.field { display: flex }`), because author styles beat the UA
  `[hidden]{display:none}`. Symptom: "Bound query" dropdown (#binding-query-picker-field, class
  `field`) stayed visible even though `QueryBindingsController` set `pickerField.hidden = true`. Same
  latent bug on #binding-query-name-field. This is ALSO why `.tabpanel[hidden]` exists.
- FIX: a global `[hidden] { display: none !important; }` reset near the top of options.html `<style>`
  (after `*{}`). Do NOT rely on plain `element.hidden` for `.field`/flex/grid elements without it.
- jsdom tests don't do layout/cascade, so `.hidden` property tests pass regardless — this bug is
  only visible in a real browser. Verify hide/show behavior in the loaded extension, not just Vitest.

## ADO project metadata came back EMPTY — MV3 content-script CORS (root cause + fix)

- SYMPTOM: options Azure DevOps tab showed org+project (parsed from tab URL, no fetch) but the
  Current team and work-item-type pickers were always empty. Old design proxied the fetch through
  the content script (`ADO_METADATA_REQUEST` round-trip).
- ROOT CAUSE (proven via CDP): in MV3 the content-script isolated world's origin is
  `chrome-extension://<id>`, so its cross-origin fetch to ADO is CORS-blocked -> "Failed to fetch"
  (ADO sends no Access-Control-Allow-Origin for the extension). The content script DID reply, but
  with empty metadata lists. Extension-PAGE fetch bypasses CORS via host_permissions BUT loses
  ADO's SameSite session cookies -> HTTP 500 "looping logins" (redirected:true). Neither works.
- FIX: fetch in the ADO tab's MAIN (page) world = first-party origin => same-origin AND carries the
  signed-in SameSite session. `ChromeAdoMetadataReader` now calls
  `chrome.scripting.executeScript({ target:{tabId}, world:"MAIN", func: fetchAdoRawInPage, args:[teamsUrl,workItemTypesUrl,fieldsUrl] })`.
  Requires "scripting" in manifest permissions (world:"MAIN" is Chrome 95+, min is 106 so fine).
  Verified live: MAIN-world fetch returns 200 + 100 teams; options picker renders all 100.
- `fetchAdoRawInPage` (`src/common/browser/fetchAdoRawInPage.ts`) is INJECTED via `Function.toString()`,
  so it MUST be self-contained: only its params + page globals (fetch/Promise), NO imports/module
  vars, and use Promise `.then()` (NOT async/await) so no esbuild transpile helper is hoisted out of
  the body. Build target chrome106 keeps it native, but keep `.then()` to be safe. Confirmed the
  bundled dist function is a standalone `function fetchAdoRawInPage(...)` with an inline `get` arrow.
- SPLIT to satisfy jscpd + keep the injected fn pure: `fetchAdoMetadata.ts` is now URL-build + parse
  only (`buildAdoMetadataUrls` -> metadata URLs or null when no project; `parseTeams`;
  `parseWorkItemTypes`; `adoCollectionBaseUrl`). Removed
  AdoFetch/AdoFetchResponse/fetchTeams/fetchAreaPaths/resolveAdoMetadata. `AdoMetadata.ts` lost the
  message contract (ADO_METADATA_REQUEST/AdoMetadataRequest/AdoMetadataResponse/isAdoMetadataRequest);
  kept AdoTeam/AdoMetadata/EMPTY_ADO_METADATA. `content/index.ts` metadata handler removed.
  `pickAdoQueryTab` `AdoQueryTabContext` gained `url` (reader needs href to build URLs).
- `requestFromTab` STAYS — still used by `ChromeAdoTabReader` (theme round-trip). Only the metadata
  reader stopped using it.
- COMBOBOX render gotcha when live-verifying: `AutocompleteInput` renders its `<li>` options ONLY on
  focus/input (setOptions alone doesn't render unless the list is already open). To count options via
  CDP you must `input.focus()` first, else `.combobox__list li` is 0 even when teams ARE loaded.

## jscpd gotcha

- `.jscpd` threshold is 0 and IGNORES `**/*.test.ts`, so PROD dedup is strict. A shared ~12-line
  "new URL(raw)+host-guard+split path" preamble across two files trips it — extract a helper
  (that's why `parseSupportedAdoUrl` exists). Test-file fakes may duplicate freely.
- Two IDENTICAL interface bodies (get/set/subscribe, ~52 tokens) ALSO trip it (minTokens 50).
  `IBrowserSyncStorage` + `IBrowserLocalStorage` now BOTH alias a shared base
  `IBrowserKeyValueStorage.ts` (`export type IBrowserSyncStorage = IBrowserKeyValueStorage`), so the
  body exists once. A class can still `implements` a type-alias-of-interface. Do NOT re-inline the
  method signatures into either alias.
- TWO MAIN-world injected fetchers CANNOT share a helper (each is serialized standalone via
  `Function.toString` → no imports/module-scope). `fetchAdoTreeInPage`'s paged `.value`-accumulate
  block tripped jscpd against `fetchAdoRawInPage`'s readPage. FIX = restructure one copy so tokens
  differ (if/for + renamed vars instead of ternary+`value`), NOT extract a shared function. But the
  pure URL-build boilerplate (parseAdoContext+new URL+adoCollectionBaseUrl+encode project) IS a normal
  module → extract it: `resolveAdoProjectContext(href)`→`{base,project}`|null in `fetchAdoMetadata.ts`,
  reused by `buildAdoMetadataUrls` AND `fetchAdoTree.buildAdoTreeUrls`.

## Project Tracking LIVE tree fetch (ADR-033) — content→background→MAIN-world bridge

- `loadTree` is NO LONGER a placeholder. Chain: `ProjectTrackingView` → `services.loadTree` →
  `MessagingWorkItemTreeLoader` (common/browser, browser-agnostic, injected SendTreeRequest) → sends
  `LOAD_QUERY_TREE_MESSAGE` {queryId, fields} (`AdoTreeRequest.ts` contract) → background onMessage
  handler builds URLs from `sender.tab.url` (TRUSTED, never content-supplied — closed op, not a
  fetch-any-URL proxy) via `buildAdoTreeUrls` → `chrome.scripting.executeScript` world:"MAIN"
  func:`fetchAdoTreeInPage` → returns raw {wiql,items} → loader `parseTrackedTree(raw, etaFieldByType)`.
- `fetchAdoTreeInPage` (common/browser): WIQL by id (`_apis/wit/wiql/{id}`) → collect ids from
  workItemRelations (target.id + non-null source.id) or flat workItems → page `_apis/wit/workitemsbatch`
  POST {ids,fields} 200/page (cap 10000 ids, 100 pages). Self-contained, `.then()` chaining, type-only
  `AdoRawTree` import (erased). Same rules as `fetchAdoRawInPage`.
- background onMessage for the tree msg MUST be a SEPARATE addListener returning `true` (async
  sendResponse); the existing open-options/binding listener returns undefined. `sender.tab?.id/url`
  undefined → sendResponse {raw:null}.
- `content/index.ts`: `sendTreeRequest` uses generic
  `chrome.runtime.sendMessage<LoadQueryTreeMessage, LoadQueryTreeResponse|undefined>(m)` to avoid
  no-unsafe-return; `etaFieldByType()` rebuilt per load from `latestSettings.workItemTypes`
  (name→etaField). empty userDirectory is still a follow-up.

## Project Tracking LIVE sprint window (team iterations) — same content→background→MAIN bridge

- `EnhancedViewServices.getSprints` (returned SprintRef[]) was REPLACED by
  `loadSprintWindow(): Promise<SprintWindow>`. SprintRef (common/ado/TrackedWorkItem) DELETED.
- Chain mirrors the tree loader: `ProjectTrackingView` → `services.loadSprintWindow` →
  `MessagingTeamIterationsLoader` (common/browser, injected send) → `LOAD_TEAM_ITERATIONS_MESSAGE`
  {team} (`AdoIterationsRequest.ts`) → SEPARATE background onMessage addListener →
  `buildAdoIterationsUrl` (common/ado/TeamIteration, from TRUSTED sender.tab.url + team) →
  executeScript world:MAIN `fetchAdoIterationsInPage` (single credentialed GET, unpaged — the endpoint
  returns the full bounded list; self-contained `.then()`) → `parseTeamIterations` → `buildSprintWindow`.
- `buildSprintWindow(iterations, {pastCount,futureCount})` (common/ado/sprintWindow, PURE/DOM-free,
  REUSABLE by any sprint-filtering view): anchors on `timeFrame==="current"` (else first "future", else
  last), slices [anchor-pastCount .. anchor+futureCount], labels by offset (0 Current, 1 Next,
  -1 Previous, >1 "{n} sprints ahead", <-1 "{n} sprints ago"). Returns
  {entries:SprintWindowEntry[] {path,name,label,relation}, currentName}, where relation is
  past/current/future (offset sign) purely so the picker can style the option.
- `SprintPicker` keeps option.value=name (raw) and callbacks return raw name — only added optional
  `SprintOption.label` for DISPLAY text (and `SprintOption.relation` for option COLOR/WEIGHT: past
  amber #c26c1d, future `var(--communication-foreground)`, current bold and neutral; also mirrored
  to the option's `data-relation`). The collapsed select mirrors the selected relation; current has
  an explicit neutral color so a selected past/future color cannot leak into it when the native list
  opens. Filtering by sprintName remains independent of presentation. Option styles are written via
  `style.cssText` because jsdom's CSSOM drops `var(...)` assigned through typed style properties.
- `content/index.ts` `loadSprintWindow` reads `latestSettings.currentTeam` (a TeamRef {id,name}, NOT a
  string) → uses `team.id` (GUID-safe) for the URL; blank/no team → {entries:[],currentName:null}.
  bounds from past/futureSprintsCount ?? DEFAULT_SETTINGS.
- `ProjectTrackingView.render` now `Promise.all([loadTree, loadSprintWindow])` — existing 2-await test
  flush pattern still works. `collectSprintsFromTree` REMOVED.
- SPRINT PILL (per-row, shown when filter OFF) = LEAF sprints ONLY. An item on the iteration ROOT
  (single top-level node, e.g. just the project/team name — iterationPath has NO backslash) is NOT a
  real sprint, so it shows NO pill. `isLeafSprint(item)` = `sprintName!=null && iterationPath!=null &&
iterationPath.includes("\\")`. sprintName = leaf of iterationPath (`sprintLeaf` in fetchAdoTree.ts).
  NOTE for tests: the epic ROOT is rendered in the HEADER, not as a row — rows are its DESCENDANTS —
  so to test root-iteration pill suppression, park a CHILD (e.g. `epic.children[1]`) on "Project", not
  the epic. Filtering (matchesSprintFilter) still uses raw sprintName; only the badge got the leaf gate.
- Two latent bugs in the pre-existing `fetchAdoTree.ts` (its own tests caught them): (1)
  `parseTrackedTree` checked queryType!=="tree" BEFORE the null check, so wiql:null returned
  error:null — must null-check FIRST (null/non-object → load error) then queryType (flat → error:null).
  (2) `htmlToText` stripped tags THEN decoded, so entity-encoded markup (&lt;p&gt;) survived — must
  DECODE entities first, THEN strip. **`htmlToText` is GONE (ADR-044):** `description` is now handed
  on exactly as ADO stored it, because stripping the tags destroyed embedded screenshots and
  `@`-mentions before `MarkdownText` could render them. Rendering + sanitizing is the control's job.
- `expect.arrayContaining(TRACKING_FIELDS)` fails TS (readonly[] not assignable) → spread
  `[...TRACKING_FIELDS]`.

## `@`-mention picker never opened on a new line

- Symptom: "`@` does nothing" in Update description. Live CDP showed the picker DID open after a
  space, but `ACTIVE_MENTION_PATTERN` listed only space/Tab/`.`/`/`/`\` (and a non-multiline `^`) as
  separators, so `@` typed at the start of a later line, or after `(` / `[` / a quote, never
  matched. Separators are now any whitespace plus that punctuation; a mid-word `@` (email) stays out.
- To debug a picker live: open the editor over CDP, set `value` + caret, dispatch `input`, then look
  for `.awesomeado-text-editor__mentions` and `elementFromPoint` on its centre to rule out stacking.

## `@`-mentions rendered as an anonymous "@mention" (ADR-046)

- ROOT CAUSE (first pass): `MarkdownText` had accepted `mentionNames` since ADR-044, but **no
  production caller ever passed it**. Grep for a rendering option before assuming it is wired — an
  optional option with zero callers is a feature that does not exist.
- ROOT CAUSE (second pass — _some_ mentions anonymous while others resolved): the directory's dedupe
  set claimed ids BEFORE the round-trip and returned early for a caller whose ids were all claimed.
  So the board's description read and a notes panel's read overlapping meant the **second** caller
  got `knownNames()` before the answer landed, rendered the placeholder, and the id was then marked
  asked forever. **An in-flight read must be SHARED (awaited), never skipped.** Symptom is
  order-dependent and looks random — the same person resolves in one place and not another.
- A failed read used to settle every id in it as "has no name" permanently. An id ADO cannot resolve
  comes back as an EMPTY match, not an error, so it is indistinguishable from a failed request
  without an explicit `complete` flag on the response. Only settle a miss when the read completed.
- Notes LOOKED fine because ADO's `renderedText` carries names; descriptions never do, and a note ADO
  returned no `renderedText` for falls back to the raw source. A note the extension **just wrote** is
  handed back with NO rendering at all, so `submitNote` has to re-resolve before repainting.
- Mentions arrive in TWO encodings and a board carries both: Markdown `@<guid>` tokens and ADO
  rich-text `<a data-vss-mention="version:2.0,<guid>">` anchors. Collecting only one leaves half the
  board anonymous. Accept EITHER quote style on the attribute — it is re-serialized by whichever
  editor last touched the item.
- Bulk endpoint = `{identityBase}/_apis/identities?identityIds=<comma-separated>&queryMembership=None&api-version=7.1`.
  It is NOT paged — it returns exactly the identities it resolved and silently omits the rest, so
  "are we paging?" is the wrong question; "did we notice the shortfall?" is the right one.
  `queryMembership=None` matters: the default expands every group each person belongs to.
  `identityBase` is **`https://vssps.dev.azure.com/{org}`** (or `{org}.vssps.visualstudio.com`) — NOT
  the collection base every other read here uses. Sending it to `dev.azure.com/{org}/_apis/identities`
  answers 404.
- `MAX_MENTION_IDS` silently DROPPED ids above the ceiling; the worker now logs that truncation and
  reports the read as incomplete so the remainder are retried rather than blacklisted.
- This is the extension's ONLY cross-origin ADO read, so `failure: "network"` here can mean CORS, not
  just a dead network. If mentions are anonymous, look for that line in Diagnostics first.
- DIAGNOSING ONE ANONYMOUS MENTION: Diagnostics now logs `Mention resolution named N of M identity
id(s); … (guid, guid)` with the unresolved ids. If the id IS listed as "did not recognize", ADO's
  IMS genuinely has no identity for that storage key — a different problem from ours.
- Name preference is `customDisplayName` → `providerDisplayName` → `properties.Account.$value`; the
  custom name is what ADO's own mention chips show.
- `MENTION_TOKEN_PATTERN` is exported as a pattern **source**, not a `RegExp`: a shared global regex
  carries a mutable `lastIndex`, so two callers using one instance interfere. (`String.replace` resets
  it, `matchAll`/`exec` do not.)
- TEST TIMING: the notes panel gained one more `await` in its load chain (the mention resolve), so
  the long-standing "2 × `await Promise.resolve()`" flush for a panel open is now THREE. The board
  did NOT gain one — the resolve deliberately runs after the first paint — which is why only one
  existing test needed a new tick.

## "no response from background" is THREE different faults (ADR-045)

- `chrome.runtime.sendMessage` resolves **`undefined`** when NO listener returned `true`. That single
  symptom covers: (a) the message was malformed, so every listener's `if (!isXMessage(m)) return`
  skipped it; (b) the worker is running OLDER code than the page (extension reloaded/updated while
  the ADO tab stayed open); (c) the worker failed to start. A rejected `sendMessage` (port closed,
  context invalidated) is a DIFFERENT path — it throws, so it lands in the caller's `catch`.
- Do NOT filter a listener on the strict type guard. Claim on `type` first (`claimsMessageType`),
  validate second, and `sendResponse` the offending field. Guard-filtering makes case (a) silent and
  indistinguishable from (b)/(c).
- A worker handler that logs nothing on success makes "never arrived" and "arrived and worked" the
  same silence. Log on ARRIVAL and again with the OUTCOME for anything a user waits on.
- To tell whether the worker even has the code: `pnpm build`, then grep the bundle for the message
  constant and count `onMessage.addListener` occurrences —
  `Select-String dist/background/service-worker.js -Pattern 'awesomeado:load-work-item-notes'`.
  Present in the bundle but silent at runtime ⇒ the browser is running a stale worker; reload the
  extension AND the ADO tab.

## AssignedTo picker — empty dropdown, popup that would not close, missing write (ADR-038)

- THREE independent bugs looked like one: (1) the control hand-rolled its own open/close instead of
  `createPopupHost`, so ONLY a second trigger click dismissed it (no outside-click, no Escape unless
  focus was in the input, no viewport clamp); (2) the results list was populated ONLY from the
  `input` handler, and `content/index.ts` wired a stub `userDirectory` returning `[]` — so it was
  always empty; (3) `onChange` went to `crewSync.onAssigneeChange` ONLY, which appends to the Feature
  Crew roster — the work item's `System.AssignedTo` was NEVER written.
- FIX = `createPopupHost` + `suggestions: () => DirectoryUser[]` rendered on OPEN (Project Tracking
  passes `collectAssignedDirectoryUsers([root])`, walking the LIVE tree so no cache can drift) +
  `MessagingUserDirectory` for real search + an ordinary `FieldWriteQueue` write of
  `ASSIGNED_TO_FIELD` with `identityFieldValue(picked)` (unique name; ADO resolves identities from
  it, display name only as fallback).
- `renderAssignedTo` now returns `AssignedToHandle extends HTMLElement { setUser }` and NO LONGER
  repaints its own label on pick (persist-then-reflect, matching StatusBadge/EtaBadge). Tests that
  asserted "label updates after selecting" had to flip.
- Identity search endpoint = `{collectionBase}/_apis/IdentityPicker/Identities` POST, pinned to
  `5.0-preview.1` (NOT `ADO_API_VERSION` — the endpoint never left preview; asking for 7.1 errors).
  Body `{query, identityTypes:["user"], operationScopes:["ims","source"], properties, options}`;
  response `results[].identities[]` → `signInAddress ?? mail` for uniqueName, dedupe across scopes
  (the same person comes back once per scope), drop `active:false`. Header
  `X-TFS-FedAuthRedirect: Suppress` is REQUIRED or an expired session answers 200 + an HTML login
  page, which parses as "no people found".
- `MIN_IDENTITY_SEARCH_LENGTH` (2) is enforced in THREE places on purpose: the control (filters
  suggestions only), `MessagingUserDirectory` (no round-trip), and
  `buildAdoIdentitySearchRequest` (returns null). Tests typing a single character will see NO search.
- jsdom gotcha: `popupHost` dismisses from DOCUMENT-level capture listeners, so a dismissal test must
  `document.body.append(control)` first — an event dispatched on a DETACHED node never reaches them.
- The post-pick Feature Crew reconcile now runs even when the person was ALREADY on the roster: the
  reconcile is what returns their tag, so skipping it left the chip on the neutral "??" pill. It
  writes nothing when nothing changed.
- `ChildItemsBadge` lost `userDirectory` / `ChildItemDescriptor.assignedTo` / `onAssigneeChange`;
  the row now takes a prebuilt `assignee: HTMLElement`, exactly like the existing `eta` slot.

## AssignedTo picker — dropdown ergonomics (focus, tags, keyboard)

- `searchInput.focus()` inside `buildPopup` was a NO-OP: `popupHost` appends the popup only AFTER
  `buildPopup` returns, and a DETACHED element cannot take focus. Fix = `PopupHostOptions.onOpened`
  (fires after mount AND after `keepPopupInView`, so focus never fights the repositioning). Any
  future control that wants focus in its popup must use `onOpened`, never `buildPopup`.
- The picker rows tag off the OFFERED PEOPLE (`suggestions()[].tag !== undefined`), NOT the chip's
  `showTag`: two chips deliberately pass `showTag: false` (Tech Lead, rolled-up children list) but
  still want a tag-bearing picker. `collectAssignedDirectoryUsers` therefore returns `TrackedUser[]`
  (tag included, `null` when untagged) instead of `DirectoryUser[]`.
- Keyboard nav keeps the highlight as an INDEX and leaves DOM focus in the search box — focusing a
  row would swallow the next keystroke and stop the query from being refined. Arrow keys wrap; the
  list re-highlights row 0 on every repaint (so Enter takes the top match and a stale index from the
  previous query can never commit the wrong person); `mouseenter` moves the same index so the mouse
  and keyboard cannot disagree. `preventDefault` on the arrows (caret jump) and on Enter (ADO's own
  surrounding form).
- jsdom does NOT implement `Element.scrollIntoView`; call it as `row?.scrollIntoView?.(…)` or the
  keyboard tests throw.
- The row highlight must use the dedicated `--control-background-hover` role rather than a generic
  surface neutral. Every concrete theme owns that contrast; the control owns no fallback color.

## Identity search found nobody outside the Feature Crew

- ROOT CAUSE: `parseAdoIdentities` dropped every identity the endpoint flagged `active:false`.
  `active` means "already a member of THIS organization", so every hit that came from the backing
  directory (`source` scope) — precisely the people the search exists to find, and the ones ADO's own
  picker offers — was thrown away. The filter is gone and `Active` is no longer even requested; an
  identity ADO will not accept is rejected at WRITE time, where the board's save indicator reports it.
- The request body is now kept to the shape of a known-good client (`.tools/ADO/Common/AdoClient.psm1`,
  `Search-AdoIdentities`): `query`, `identityTypes:["user"]`, `operationScopes:["ims","source"]`,
  `properties`, `options:{MinResults:1,MaxResults:n}`. Do NOT re-add speculative fields
  (`queryTypeHint`, `filterBy*`, a larger `MinResults`) — that client proves they are unnecessary,
  and this preview endpoint rejects what it does not expect.
- `fetchAdoIdentitiesInPage` used to collapse EVERY failure to `null`, so a rejected request, an
  expired session and a real "nobody matched" were the same thing to the picker ("No people found.")
  and to the log. It now returns `AdoIdentitySearchOutcome { status, body, failure }` and the worker
  logs `Identity search failed (<failure>, HTTP <status>)`. NEVER log ADO's error text here — it
  quotes the query, which is a person's name (AGENTS.md §9). Diagnostics is the FIRST place to look
  when the picker finds nobody.
- `parseAdoIdentities` reads the identity groups from `results`, `value`, or a bare array, so an
  envelope difference degrades to the same parse instead of to an empty directory.
- A network round-trip needs a MOVING signal: one line of small text is missed, so the picker's
  status row carries a CSS-animated spinner (keyframes in a `<style>` inside the popup, so it lives
  and dies with the popup and would still work inside a shadow root). The status row is muted with
  `color:inherit` + `opacity`, never a secondary-color token.

## Options Work item types table — UI refinements (AutocompleteInput + WorkItemTypesController)

- `AutocompleteInput.enableFloating()`: switches the suggestion list to position:fixed computed from
  `input.getBoundingClientRect()` so it ESCAPES the `.wit-table-wrap` overflow clip (overflow-x:auto
  computes overflow-y to auto → clipped otherwise). Flips ABOVE the input when
  spaceBelow<listHeight && top>spaceBelow. Tracks input via capturing document 'scroll' (non-bubbling,
  capture catches descendant scroll boxes) + window 'resize'; listeners attach in openList()/detach in
  close()+dispose(). Fixed escapes overflow only because no ancestor has transform/filter/will-change
  (verify before reusing). WIT type + state comboboxes call enableFloating(); area-path/team ones stay
  absolute.
- `AutocompleteInput.reopen()`: re-opens the list for the current value ONLY if input is still the
  activeElement. `commitState()` calls it after placing a chip because a pick keeps focus, so no fresh
  'focus' event fires to reveal the remaining pool ("dropdown doesn't reappear after adding a state").
- Type picker = new-row only: `applyType()` shows a read-only colored `.wit-type__label` and hides
  `combobox.root` (`typeComboboxRoot(row)`); `clearRowType()` reverses it. The type `<input>` STAYS in
  the DOM (hidden), so `typeInput()`/`setAvailableTypes()`/`commitType()` still work by querySelector.
  A chosen type is not re-editable — remove the row to change it.
- Row delete is now the compact "×" (`.wit-row__delete` restyled like `.wit-col__delete`), not a big
  "Remove" danger button.
- `.app` is fluid now: `padding: 24px 5vw 40px` (no max-width) so side margins scale with window width.
- WIT ROW ORDER IS MEANINGFUL = parent→child, top-most parent first (Epic→Feature→Story→Task).
  `workItemTypes` ARRAY ORDER is the hierarchy; `normalizeWorkItemTypes`/`collect()`/`render()` all
  preserve it, so save+export+import keep order (arrays iterate in order). Each type row has a grip drag
  handle (data-role="type-drag", span.wit-row__drag, draggable=true, first child of
  .wit-row__type-inner). `handleDragStart` branches: `closest(ROW_DRAG_SELECTOR)`→startRowDrag (tracks
  this.draggingRow, sets setDragImage(row)); else chip drag (this.draggingChip).
  `handleDragOver`/`Drop` check draggingRow FIRST (dropRow: before/after target by index, then
  renderEtaSection()+persistTypes()), else chip logic. `endDrag` clears BOTH. `dropRow` MUST call
  `renderEtaSection()` so the read-only ETA list re-renders in the new table order (ETA list mirrors
  committedRows() = DOM order). Tests dispatch plain Event (no dataTransfer) so the
  transfer/setDragImage branch is skipped — guard setDragImage with typeof check.
- DROP INDICATOR: `handleDragOver` (row branch) calls `showDropIndicator(target)` which adds
  wit-row--drop-before (dragging up) or wit-row--drop-after (dragging down) to the hovered row, tracked
  in this.dropIndicatorRow; `clearDropIndicator()` removes both classes; `endDrag()` clears it too. Same
  before/after index logic as dropRow so preview matches landing. CSS draws the line on `> td`
  (box-shadow inset ±2px var(--accent)) — a border on `<tr>` is unreliable. Hovering the dragged row
  itself shows no line.

## popupHost — a popup opened inside a SHORT scroll box was clipped away (ETA picker in the rollup)

- SYMPTOM: clicking the ETA in the ChildItemsBadge ("done / total") popup showed no date picker at
  all — just stray scrollbar arrows at the popup's right edge. ROOT CAUSE: that popup is
  `max-height:320px; overflow-y:auto`, and with one child it is ONE ROW TALL. The ETA picker anchors
  at `top:100%` (below the row) = outside the scroll box's content box → clipped to nothing.
  `keepPopupInView`'s shift/flip could not help: no amount of nudging fits a 34px popup into a 34px
  box, and `bottom:100%` would still be inside the same clip.
- FIX (shared, in `popupHost.keepPopupInView`): if the popup does NOT fit inside `visibleBounds`
  (window narrowed by clipping ancestors) but DOES fit inside `windowBounds`, `anchorToViewport()`
  switches it to `position:fixed` at the trigger's `getBoundingClientRect()` (left, bottom+4) and the
  shift/flip then runs against the window. Every popupHost control gets this for free.
- The escaped box is DERIVED from the trigger rect, never re-measured — the browser has not re-laid
  out yet, and jsdom performs no layout at all (tests stub `getBoundingClientRect` on trigger+popup).
- FLIP differs per mode: absolute → `top:auto; bottom:100%`; fixed → `top = triggerTop - height - 4`
  in px (`bottom:100%` on a fixed popup resolves against the VIEWPORT, not the trigger).
- Guards that must stay: escape only when the WINDOW has room (else a too-big popup just moves
  somewhere equally unusable — protects the existing "never shifts past the left edge" behaviour);
  and a fixed popup no longer travels with its trigger, so `open()` arms a capture-phase document
  `scroll` listener (scroll does NOT bubble) that closes it, ignoring scrolls inside the popup itself.
- Fixed escapes overflow ONLY because no ancestor has transform/filter/will-change/contain (same
  caveat as `AutocompleteInput.enableFloating`). Verify before adding any such style to the overlay.

## popupHost — a right-click menu opened at the POINTER ran off the bottom of the window

- SYMPTOM (Sprint View cards): right-clicking a card opened `ItemContextMenu` with its lower commands
  cut off — and only for SOME click positions inside the card, which made it look random.
- ROOT CAUSE: `keepPopupInView` had exactly two vertical answers — leave it below the trigger, or flip
  it above — and `flipAboveTrigger` silently did NOTHING when the popup fitted in neither. That is
  never reachable for a badge popup (short popup, trigger near an edge) but is routine for a menu
  anchored at the POINTER: the sprint card menu is ~460px tall, so for every click y in roughly
  `(boundsBottom - 8 - height, height + boundsTop + 8)` it neither fits below nor above.
- FIX: `keepBottomEdgeInView` flips when there is room above and otherwise `liftInsideBounds` slides
  the popup up by the spill, capped at the headroom so it can never be pushed off the TOP edge (the
  vertical mirror of `shiftInsideBounds`).
- The lift is written as a negative `margin-top`, NOT as `top`: the popup arrives anchored either as a
  percentage against its trigger (`top:100%`) or as a pixel offset against the viewport
  (`anchorToViewport`), and only a margin means the same thing in both. `getComputedStyle().marginTop`
  is always px; `getComputedStyle().top` on a `top:100%` popup is not usable in jsdom.
- Deliberately NOT capping `max-height` + `overflow-y:auto` for a popup taller than the whole visible
  area: `overflow-y` on `ItemContextMenu` would also clip its `left:100%` submenu flyouts.

## A WRAPPING popup must set `width:max-content` — shrink-to-fit resolves against its ~30px anchor

- SYMPTOM: the ChildItemsBadge rollup popup rendered ~240px wide with every title broken ONE
  CHARACTER PER LINE, no matter how large `max-width` was set.
- ROOT CAUSE: every popupHost control anchors its popup `position:absolute; top:100%; left:0` inside
  a `position:relative` root that is only as wide as its trigger (here the "2 / 3" chip, ~30px). For
  an absolutely positioned box with `width:auto`, shrink-to-fit is
  `min(max(min-content, available), max-content)` where **available = containing block width − left**
  — i.e. ~30px. So the popup collapsed onto its `min-width` floor, the title column got the few
  pixels left after the checkbox/assignee/ETA, and `overflow-wrap:anywhere` made min-content a single
  character. `max-width` is a CAP and can never restore width shrink-to-fit already gave away.
- FIX: `width:max-content` on the popup, with `min-width` as the floor and `max-width` (viewport
  based) as the cap. Width then comes from the rows, and only the viewport forces a wrap.
- WHY ONLY THIS CONTROL: StatusBadge / OrderingPicker / AssignedTo / SprintPicker / EtaBadge popups
  use `white-space:nowrap` rows, so their min-content IS the full row width and shrink-to-fit lands
  on it by accident. Any NEW popup whose content wraps hits this — set `width:max-content`.
- It also masked itself: when the popup does not fit its clipping ancestor, `keepPopupInView`
  switches it to `position:fixed`, whose containing block is the viewport — so the same markup could
  look correct in one place and collapse in another purely from where it opened.

## Follow-ADO erased the rollup checkbox's BOX (third instance of the same token trap)

- SYMPTOM: in the ChildItemsBadge popup the completion checkbox showed only a floating tick under
  "Follow ADO" — no frame, no inset around the check — while Light/Dark/Blue drew the box correctly.
- ROOT CAUSE: the box used `var(--palette-neutral-20, …)` / `var(--palette-neutral-8, …)`. A PINNED
  theme sets those to its own translucent neutrals, but under Follow ADO they fall through to ADO's
  values, which are the surface colors this popup is already painted with — frame and fill vanish
  into the background.
- FIX: dedicated `--control-border-emphasis` and `--control-background-muted` roles preserve the
  tuned contrast while moving the values into each concrete theme.
- RULE OF THUMB: a neutral token is fine for a wash ON a surface, but NEVER for something that must
  be DISTINGUISHABLE FROM that surface (borders of a chip on a popup, a row highlight, a checkbox
  frame). Prior instances: the AssignedTo row highlight, and the EtaBadge popup borders.
- FOURTH instance (`ItemContextMenu`, the item right-click menu): its hover wash was copied from a
  generic surface neutral. It now uses `--control-background-hover` plus
  `--control-border-strong`; new controls should reuse those roles for the same contrast need.
- Geometry note for that checkbox: the tick is two borders of a rotated box, so rotation costs a
  factor of √2 — its bounding box is `(arm + stroke + stem + stroke) / √2`. Keep that under the box's
  INNER size (edge − 2 × border) or the check touches the frame. It self-centers with
  `left:50%; top:46%; transform:translate(-50%,-50%) rotate(45deg)`, so box and tick can be resized
  independently; the 46% is optical centering (a check reads low when geometrically centered).

## Memory bank / changelog state (deep-review)

- Memory bank was FLATTENED (no wave/history narrative) — treat current state as the repo baseline.
  `decisions.md` ADR-017..020 cover observeStorageKeys, AdoHost single-source, store-owns-RMW, and the
  host-wide-injection+route-gated performance posture. `systemPatterns.md` references ADR-020.
  ADR-021..023 now cover source-aware logging, decisions-log-their-signals, and the Diagnostics
  source filter + View Log deep link. ADR-025 records the component→source rename + dropdown filter.
- ChangeLog: shipped work consolidated under `## 0.1` (unpublished); `## Next Version` accumulates
  the current unreleased bullets.

## Environment quirk — spurious terminal exit code (DO NOT chase it)

- `pnpm`/`cmd` invocations in this developer's PowerShell print a spurious "The system cannot find the
  path specified." line and the run tool reports a trailing "Command exited with code 1" EVEN WHEN the
  command fully succeeded. Root cause is a cmd AutoRun pointing at a missing path (fires for every
  cmd/.CMD shim like `pnpm.cmd`); it does NOT reflect the tool's real result. This is a machine-local
  quirk, recorded here so agents on this developer's machines don't waste time chasing it.
- JUDGE SUCCESS BY THE verifier's final `Verification passed.` line, not a trailing wrapper exit
  report. The static stages run concurrently and coverage follows only when all of them pass; a
  failure names the failed stage. Do not rerun verify to hunt a phantom failure.
- Invoke as `pnpm.cmd` if bare `pnpm` fails to resolve in that shell. Lint has zero warning tolerance;
  any warning is a real gate failure.

## Source-aware logging (src/common/logging)

- `LogEntry.source` is an OPTIONAL `string` = the emitting CLASS NAME by convention (free-form, NOT a
  closed union). `formatLogEntry` emits `[ISO] LEVEL [source] message` (source omitted when absent).
  `normalizeLogEntry` reads the LEGACY `component` key into `source` (`pickSource` helper) so
  pre-rename buffered entries keep their origin after upgrade.
- NO LogComponent union anymore (`LogComponent.ts` DELETED). `ILoggerFactory.forSource(source: string)`
  → Logger that stamps source on each entry and prefixes console.error `AwesomeADO [source]:`.
  Composition roots build via `createLoggerFactory()` / `createLogging()` (createLogging also returns
  logStore for the options Diagnostics view) and pass a class-name LITERAL per collaborator (never
  `this.constructor.name` — minification-safe). Source names decided: background/content/options for
  wiring contexts; QueryPageController, QueryBindingController, BrowserSyncSettingsStore,
  BrowserSyncQueryBindingStore, StatusReporter for classes. LoggerFactory is NOT a composition root →
  needs coverage.
- Shared stores take logger as an OPTIONAL ctor arg (absent = no-op, no behavior change):
  BrowserSyncSettingsStore, BrowserSyncQueryBindingStore. They log SAVES BY NAME ONLY, never values
  (keeps org/team identity out of an exportable log).
- Decision sites log only on a FLIP (dedup by remembering last conclusion) with signals + reason:
  QueryPageController (enhance vs leave-on-ADO, reason=not-a-query-route|ado-not-configured|
  query-not-bound|bound-view-active|bound-standard-active), QueryBindingController (config
  completeness, button/menu show/hide/open).
- Diagnostics source filter = a SEARCHABLE MULTI-SELECT DROPDOWN (`src/options/MultiSelectFilter.ts`, a
  GENERIC options-page widget with no logging knowledge — reusable). Hidden until ≥1 source exists.
  `DiagnosticsController` derives distinct source keys DYNAMICALLY from entries (unlabeled →
  `(unlabeled)`), feeds them to `sourceFilter.setItems` (rebuilds list only when the set changes),
  tracks hidden sources in a Set keyed by source (survives re-render), AND-combines with errors-only.
  Dropdown: type-to-filter search + Select all/Clear all; closes on outside pointerdown or Escape;
  `dispose()` removes listeners. Row source cell uses `.log-row__source`.
- "View Log" menu footer (separator + item) appended to EVERY BindingMenu variant → sends
  {type:OPEN_OPTIONS_MESSAGE, section:"diagnostics"}. `optionsPath(section)` appends
  `?section=diagnostics`; options/index reads `readOptionsSectionFromSearch` → `tabs.activate(
sectionTabId(section))`. Section contract is a typed OptionsSection (isOptionsSection) in
  `BindingRequest.ts` shared by sender + reader.

## Views architecture (src/content/views + src/common/view-common) + enhanced surface

- LAYOUT (moved from src/common/views, ADR-027): concrete views live under `src/content/views/<view>/`
  (they ARE content — they replace the ADO page). PURE CONTRACTS live in `src/common/view-common/`.
  One folder per view holds BOTH halves (config + renderer) together for readability.
- CONTRACTS in `src/common/view-common/` (Dependency Inversion, NOT a §6 break):
  - `ViewType.ts` = config contract (ViewType/ViewTypeProperty/ViewTypeOption/ViewTypePropertyKind +
    viewTypePropertyKind() + resolveViewTypePropertyValue()).
  - `EnhancedView.ts` = renderer contract { id, render(context) }; EnhancedViewContext = { doc,
    queryId, properties }. Renderer returns a FRESH element each call (caller owns lifecycle).
- CONCRETE views in `src/content/views/`:
  - `viewCatalog.ts` (VIEW_TYPES=[sprintViewType, projectTrackingViewType] + getViewType(id)) = the
    CONFIG catalog. `enhancedViewRegistry.ts` (ENHANCED_VIEWS + getEnhancedView(id)) = the RENDERER
    registry. Each view folder `<view>/` has `<view>ViewType.ts` (config) + `<view>View.ts` (renderer).
    Current views: sprint, project-tracking. Keep VIEW_TYPES and ENHANCED_VIEWS in the SAME order.
- THE §6 EXCEPTION (scoped, lint-enforced): options builds the binding form from view CONFIG, so
  `src/options/query-bindings/QueryBindingsController.ts` imports VIEW_TYPES from
  `content/views/viewCatalog`. This is the ONLY allowed options→content import. Enforced by
  `import-x/no-restricted-paths` in eslint.config.js: zone target ./src/options, from ./src/content,
  except ["./views/viewCatalog.ts"]. Recorded as ADR-027.
- GUARDRAIL (why the exception is safe): a `<view>ViewType.ts` must NEVER import its `<view>View.ts`, so
  viewCatalog pulls ZERO renderer DOM into the options bundle (tree-shaking keeps options clean).
  The renderer (enhancedViewRegistry + *View.ts) is imported ONLY by content.
- Shared per-view building blocks live in `src/common/view-common/control/**` (ViewScaffold = placeholder
  title+message shell, self-contained inline styles, textContent so XSS-safe). Future cross-view
  components (context menu, sprint selector, queued writes back to ADO) go here too.
- FULL-WINDOW COVERAGE is solved ONCE in `EnhancedViewSurface` (NOT per view): the host div is a FIXED
  overlay (position:fixed;top/left/right/bottom:0;z-index:2147483646;overflow:auto;background:
  var(--background-color,#fff)) kept ALIGNED to ADO's own content region so the breadcrumb bar AND the
  left navigation rail both stay visible. top/left are re-synced LIVE from
  `[role=main].getBoundingClientRect()` (syncOverlayToContent, change-detected via
  overlayTop/overlayLeft so it only writes on a real move). The left rail is COLLAPSIBLE so its width
  changes at runtime — the overlay MUST follow it (that was the bug: measure-once left the widened rail
  peeking under the view). Hide rule is visibility:hidden (NOT display:none) so [role=main] keeps its
  box and stays measurable. Live tracking = ResizeObserver on [role=main] (guarded: typeof
  ResizeObserver!=="undefined" — jsdom lacks it) set up in trackContentRegion (re-observes only when
  ADO swaps the main instance); the keep-alive MutationObserver ALSO calls trackContentRegion each
  mutation (drives the sync in jsdom + catches moves w/o size change). Fallback top/left 0 (full
  window) until measurable; reset on restore(). Shared ViewScaffold root uses
  min-height:100%+box-sizing:border-box so placeholder text centers in the WHOLE window (was 60vh,
  which under-filled). Do NOT re-solve page coverage inside individual views — the overlay gives every
  view the full window below the bar.
- `PageBlanker` was REPLACED by `src/content/query-page/EnhancedViewSurface` (PageBlanker.ts +
  .test.ts DELETED). `apply(request|null)`: request={viewId,queryId,properties}; resolves via
  `getEnhancedView`; null OR unknown viewId → restore ADO; else mount hidden [role=main] + fixed host
  overlay (id awesomeado-enhanced-view) + render the view. Skips re-render on unchanged signature
  (viewId\0queryId\0JSON.stringify(props)). MutationObserver keep-alive re-attaches if ADO drops the
  host (mirrors BindingButton.keepPlaced). `QueryPageController` now takes EnhancedViewSurface (not
  PageBlanker), decide() returns {request,reason}; flip-dedup logs enhanced:<viewId> vs left-on-ado.
- GOTCHA (log-count tests): on a query route the FIRST refresh after settings arrive ALWAYS logs a
  conclusion (enhanced or left-on-ado). If a test applies settings before bindings it logs
  left-on-ado FIRST then enhanced:<view> = 2 calls. Order applyBindings BEFORE applySettings so the
  first refresh concludes enhanced:<view> directly (1 call).
- Adding a view: folder + `<view>ViewType.ts` + `<view>View.ts` (renderViewScaffold hello-world) + one
  line in viewCatalog.ts + one in enhancedViewRegistry.ts + README. Documented in the
  add-enhanced-view skill (`.agents/skills/add-enhanced-view/SKILL.md`, listed in AGENTS.md §13).

## Settings import/export (AwesomeADO.config)

- `src/common/settings-transfer/AwesomeAdoConfig.ts` (PURE, no DOM/chrome): `exportConfig(settings,
bindings)`→indented JSON {awesomeAdoConfigVersion,settings,enhancedQueries}; `importConfig(text)`→
  {settings,enhancedQueries} (JSON.parse then require a marker: numeric awesomeAdoConfigVersion OR
  a settings/enhancedQueries key, else throw — stops an unrelated JSON from wiping config to
  defaults; then normalizeSettings/normalizeBindings). CONFIG_FILE_NAME="AwesomeADO.config".
- `src/options/settings-transfer/SettingsTransferController`: Export/Import buttons + hidden file
  input + status line on the APPEARANCE tab (options.html card after Default view). Reads BOTH
  settingsStore + bindingStore; import writes settings via store.write(full) + bindings via
  bindingStore.replaceAll (wholesale). Download/read use AMBIENT browser APIs (Blob/URL/anchor,
  file.text()) inline like DiagnosticsController — NOT injected; test via mocking URL.createObjectURL
  - spyOn(HTMLAnchorElement.prototype,'click') + a real File. Only chrome.* is injected (via stores).
    Wired in options/index.ts (composition root). Reviewer expectation: ambient DOM/URL/Blob inside a
    controller is fine; only chrome.* must be injected.

## Options tab REUSE + in-place section reveal (View Log always lands on Diagnostics)

- PROBLEM: chrome.tabs.create NEVER dedupes, so Options-then-View-Log stacked duplicate options
  tabs, and a duplicate could open on the default Appearance tab — making "View Log shows
  Diagnostics" unreliable when options was already open. (The URL deep-link itself was proven
  correct end-to-end via CDP; the failure mode is the SECOND tab, not the wiring.)
- FIX (background/index.ts, composition root, excluded from coverage): track the last options tab id
  in an in-memory `lastOpenedOptionsTabId`. reuseOrOpenOptionsTab: if set, focusExistingOptionsTab
  (chrome.tabs.update{active:true} + chrome.windows.update{focused:true}) and, when a section is
  requested, chrome.tabs.sendMessage(tabId, {type:REVEAL_OPTIONS_SECTION_MESSAGE, section}); on any
  throw (tab closed) clear the id and fall back to chrome.tabs.create (store tab.id).
- options/index.ts registers chrome.runtime.onMessage → isRevealOptionsSectionMessage →
  tabs.activate(sectionTabId(section)) so the OPEN tab switches section IN PLACE (no reload, keeps
  in-progress edits). Load-time (?section=) and live-reveal BOTH resolve the tab element id through
  ONE shared sectionTabId(section) map in BindingRequest.ts (SECTION_TAB_IDS) — keep them in sync.
- NO "tabs" permission needed: we track the id in memory rather than chrome.tabs.query({url}).
  chrome.tabs.get/update/create + chrome.windows.update work without "tabs". The id is forgotten on
  SW recycle (harmless: one-time fallback to a fresh tab). Contract added to BindingRequest.ts:
  REVEAL_OPTIONS_SECTION_MESSAGE, RevealOptionsSectionMessage, isRevealOptionsSectionMessage,
  sectionTabId — covered by BindingRequest.test.ts.
- VERIFIED live (CDP probe5): send OPEN_OPTIONS (no section) → 1 options tab (Appearance); then send
  OPEN_OPTIONS section=diagnostics → STILL 1 tab (reused, url unchanged options.html) now on
  aria-selected tab-diagnostics. No duplicate.
- If the USER still sees View Log on Appearance after a build: they are running a STALE unpacked
  extension — reload it in edge://extensions / chrome://extensions after `pnpm build`.
- SAME reuse-tab gap existed for "Enable Enhanced View" (OPEN_BINDING_SETTINGS_MESSAGE): reusing the
  open options tab only focused it (URL unchanged, no re-read) so the bind form never populated. FIX
  mirrors the section-reveal: BindingRequest.ts adds REVEAL_BINDING_SETTINGS_MESSAGE {queryId,
  queryName?} + isRevealBindingSettingsMessage (shares hasBindingQueryFields with the open guard to
  dodge jscpd). background/index.ts now passes a RevealMessage (RevealOptionsSectionMessage |
  RevealBindingSettingsMessage) to focusExistingOptionsTab and sends it on reuse; the section reveal
  object MUST be typed `const reveal: RevealMessage | undefined` or its `type` widens to string (TS2345).
  options/index.ts registers a listener (inside the binding block, where `tabs` + `bindings` are in
  scope) → tabs.activate("tab-bindings") + bindings.revealFixedQuery(queryId, queryName ?? null).
  QueryBindingsController.revealFixedQuery re-reads the store (picks up a binding added since load)
  then re-runs initFixedQuery. Test tip: seed a post-load binding via store.read.mockResolvedValueOnce
  (NOT store.bind(...) directly — vi.fn ReturnType isn't callable under TS, TS2348).

## Feature Crew reconciles MUST be serialized (lost-update / reverted-tag bug)

- SYMPTOM: adding a new assignee tag on the Project Tracking board set the pill for ~1s then reverted,
  and the tag was not persisted anywhere (no error logged).
- ROOT CAUSE: `createFeatureCrewSync.reconcile` (content/views/project-tracking/ProjectTrackingView.ts)
  was fire-and-forget. Every reconcile is a READ-MODIFY-WRITE against the ONE shared Feature Crew work
  item (`background/index.ts reconcileFeatureCrew` → MAIN-world find + apply). The load-time `seed()`
  reconcile and a `setTag()` reconcile ran CONCURRENTLY. The seed reconcile (which knows nothing about
  the just-picked tag) resolves last, so its `onReconciled(members-without-tag)` → `applyCrewMembers`
  → `applyFeatureCrewTags` repaints the pill tag-less (the "revert"). On a first-ever load the two
  concurrent creates also clobber each other so the tag lands nowhere. The tree renders "??" pills
  SYNCHRONOUSLY before the seed resolves, so the user can retag inside the race window.
- FIX: chain every reconcile onto a single `reconcileChain: Promise<void>` in `createFeatureCrewSync`
  so they run strictly one-at-a-time (snapshot `assignees` at execution time; swallow errors to keep
  the chain alive — the writer logs its own failures). seed then always completes (creating the item)
  before setTag reads it, so the tag write is last and is never lost/reverted. General rule: any
  read-modify-write against a shared ADO item from the view MUST be serialized, never fired in parallel.
- TEST TIMING: serialization adds ONE microtask hop before `services.featureCrew.reconcile` is called,
  so tests that assert reconcile-request counts right after `render()` must drain with
  `await new Promise((r) => setTimeout(r, 0))` (full macrotask flush), NOT one or two
  `await Promise.resolve()`. The regression test drives a DEFERRED fake reconcile (pending[] of
  settle() closures that apply the request like the real background) and asserts the setTag reconcile
  does NOT fire until the seed is settled.

## Test-assertion traps found in a repo-wide test scrub (2026-08)

Recurring shapes that let a BROKEN implementation ship green. Check for these when writing or
reviewing any test here.

- REJECTED-WRITE TESTS MUST ASSERT THE ATTEMPT. On the persist-then-reflect boards the state after a
  refused write is by construction identical to the state before the click, so "unchanged" is equally
  true of code that never enqueued anything. Always assert the exact attempted patch first, THEN that
  nothing moved.
- `vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1))` CANNOT prove "one patch". It resolves on the
  first matching tick and never looks again, so a second write fired a microtask later is invisible.
  Follow it with a microtask drain and assert the whole `spy.mock.calls` array.
- `expect.any(Function)` on a `currentRev` resolver asserts nothing: the rev guard IS that closure.
  Invoke it, then mutate the live item and invoke it again to prove it reads live state.
- `writes[0]` + `toMatchObject` hides extra writes AND missing `rev`/`baseValue`. Prefer
  `expect(writes).toEqual([...])` — exact array, exact payload (see AGENTS.md §12 batch-write rule).
- Assertions inside `if (el)` or inside `nodeList.forEach(...)` run ZERO times on an empty render, so
  the test gets weaker the more broken the code is. Assert the expected count/identity BEFORE looping.
- Count-without-identity (`rows.length === 3`, `badges.length > 0`) passes on wrong items, duplicates
  and reversed order. Assert the ordered array of titles/ids instead.
- Controls that always render an element (`renderEtaBadge` emits "No ETA", `renderChildren` emits an
  empty container) make `toBeTruthy()`/`not.toBeNull()` unfalsifiable as a FINAL assertion.
- `restoreMocks` does NOT undo `Object.defineProperty(window.navigator, ...)` or a board left in
  `document.body`; both leak to every later test in the file. Clean them in `afterEach`.
- Comparing two values both produced by the code under test (`slot.style.minHeight` vs
  `title.style.lineHeight`) degrades to `expect("").toBe("")` when both regress. Pin the literal.
- A settle gate must observe the NEW state (picker value / new item ids), not merely "not the loading
  text" — any error banner or the previous render satisfies the negative form.
- NEVER format jsdom objects (`File`, `Blob`, elements) into an `it.each` title with `%o`/`%j`. The
  worker crashes serializing the title over IPC with `RangeError: Invalid typed array length` in
  `node:internal/child_process`, and the stack names no test. Use a plain string label column.

## "No response from the worker" almost always means a STALE service worker, not a broken call

- SYMPTOM: `Could not read the signed-in Azure DevOps identity (no response).` while, in the same
  millisecond, `Team-members read completed: members=10.` succeeded through the SAME
  content -> background -> MAIN-world path. The user reasonably concluded the identity read was
  broken, since a roster read only succeeds for an authenticated session.
- NOT THE CAUSE: the endpoint. Probing `_apis/ConnectionData?api-version=7.1-preview.1` live in the
  ADO page returned HTTP 200 with `authenticatedUser` **both with and without** the
  `X-TFS-FedAuthRedirect: Suppress` header, so neither the URL nor the headers were at fault.
- ROOT CAUSE: the running MV3 service worker predated the build. Chrome re-reads an unpacked
  extension's **content scripts from disk on every page load**, but the **service worker keeps
  running the code it was started with**. So a rebuild + page reload silently produces a page whose
  content script knows a message type the live worker has never heard of. `sendMessage` then resolves
  `undefined` (nothing claimed it) in ~0 ms — which is why the failure arrived BEFORE the slower
  roster read it was issued alongside.
- FIX / RULE: after `pnpm build`, **reload the extension**, not just the ADO tab. Any new
  content->background message type is dead until you do.
- RULE for code: never report a data-less reply as "no response". `common/browser/workerReply`
  exists for this: `UNHANDLED_BY_WORKER` names the stale/stopped-worker case in words that tell the
  reader to reload the extension. A messaging client must keep three outcomes apart — the message was
  not claimed (`response === undefined`), the worker served it and the read failed
  (`raw === null`, report `error` or `HTTP status`), and Azure DevOps answered but named nobody.
  Collapsing them is what turned a 30-second fix into a hunt for a network fault.

### Live recipe: is a worker listener actually registered?

Send the message from the extension's OWN options page over CDP and look at what comes back. An
extension page in a tab still supplies `sender.tab`, so a registered handler answers with a refusal
(e.g. `sender tab URL is not a supported project-scoped ADO location`) instead of `undefined`:

```js
// Runtime.evaluate against the chrome-extension://<id>/options/options.html target on port 9222
chrome.runtime.sendMessage({ type: "awesomeado:read-current-user" });
// undefined  -> no listener claimed it: the worker is stale or failed to start
// { ... }    -> the listener is live; read its error for the real reason
```

`chrome.runtime.reload()` evaluated in that same page restarts the worker from disk, after which the
same probe answers. That two-step (probe, reload, probe again) turns "is my code even running?" from
a guess into a fact.

## The All Projects catalog reported "no tracking query" for projects that plainly had one

- SYMPTOM: rows whose project carried a saved-query hyperlink (e.g. `7588013`, `7604481`) still
  showed the query control disabled and still offered **Create Project Query**.
- CAUSE: `parseProjectQueryLinks` accepted a `Hyperlink` relation ONLY when
  `attributes.comment === "AwesomeADO project tracking query"`. Real teams link the project's
  tracking query through Azure DevOps' own "link to a saved query", which stamps
  `"Saved query: <name>"`. Every such link was invisible, so the catalog reported none.
- RULE: the stamp decides **ownership, not recognition**. Recognition falls back in order: the
  stamped link, else a LONE saved-query hyperlink (adopted, `managed: false`), else none — several
  unstamped candidates name none rather than pick whichever ADO listed first. Deletion
  (`Mark completed` → "Complete and delete query") is gated on `managed`, because a query somebody
  else saved is not this extension's to remove.
- `ProjectQueryLink` also carries the link's own `url`: a hand-made link can point at a query in
  another project of the organization, and rebuilding the address from the board's own page would
  silently redirect it.

### Live recipe: what does the work item ACTUALLY link?

`Runtime.evaluate` this in the ADO tab (port 9222) — it is the same call the worker injects, so what
it prints is exactly what the parser is handed:

```js
fetch(
  location.origin +
    "/" +
    location.pathname.split("/").filter(Boolean)[0] +
    "/_apis/wit/workitemsbatch?api-version=7.1",
  {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: [7588013], $expand: "Relations" }),
  },
)
  .then((r) => r.json())
  .then((b) =>
    b.value[0].relations
      .filter((x) => x.rel === "Hyperlink")
      .map((x) => [x.url, x.attributes && x.attributes.comment]),
  );
```

## A shared control went dead because its host assigned `style.cssText`

- SYMPTOM: no ETA on the All Projects catalog could be clicked to edit. No hand cursor, and a click
  that did land opened the date picker somewhere nobody could see — it read exactly like "something
  is covering it".
- CAUSE: `ProjectRow.renderRowEta` sized the badge with
  `badge.handle.style.cssText = "flex:0 0 auto;font-size:11px;margin-left:auto"`. Assigning
  `cssText` REPLACES the whole inline declaration block, so it deleted the styles `renderEtaBadge`
  had just written on its own root: `cursor:pointer` (the only affordance saying it is editable),
  `position:relative` (the containing block its `position:absolute` popup is anchored to),
  `display:inline-flex`, and the severity `color`/`font-weight` `applyState` had set. The click
  handler survived, so nothing threw and no test caught it — the control was merely invisible and
  unadvertised.
- RULE: a host NEVER assigns `style.cssText` to an element a shared control returned. Set individual
  properties (`el.style.flex = …`), which is what `ProjectTrackingView` already did. The same trap
  applies to any control that styles its own root: EtaBadge, AssignedTo, StatusBadge, the popup
  hosts.
- Related: a type that declares no `etaField` now renders NO badge on the catalog instead of a
  read-only "No ETA" — a placeholder sitting in the editable column only invites clicks that can
  never do anything.

## A pill variant repainted itself and stopped matching the SAME variant elsewhere

- SYMPTOM: an unaccepted Interrupt on a Sprint View / Project Tracking card had no violet outline and
  sat at a different height than the visually identical Interrupt pill inside the right-click menu.
- CAUSE: `MarkerPill.renderMarkerPill` builds the base styles, then the opener variant APPENDED its
  own to the same `cssText`. Those trailing declarations won: `border:none` erased the
  `1px solid var(--marker-interrupt-background)` edge that is the only thing distinguishing a raised
  Interrupt from an accepted one, and `font:inherit` (a shorthand) reset the base `line-height:1.6`.
  A `<button>` also brings its own `font-family`, `margin` and `box-sizing`, none of which the base
  stated, so the button and the `<span>` were never the same pill.
- RULE: a behaviour variant (opener, toggle) may add BEHAVIOUR and a cursor, never paint or geometry.
  A control rendered as `<button>` in some places and `<span>` in others must state every property a
  UA button default would otherwise supply — `font-family`, `margin`, `box-sizing`, and a border that
  is drawn `transparent` when the variant has no edge. Never use the `font` shorthand to do it; it
  silently resets `line-height`.
- Different variants (accepted vs. raised Interrupt, filter toggle vs. label) SHOULD look different.
  The invariant is that one variant renders identically on every surface.

## Right-clicks on a card: disabled buttons do NOT swallow `contextmenu` (Edge 154)

- CHECKED while making the whole Consumers View card open the item menu: a right-click on a
  `disabled` `<button>` still dispatches `contextmenu`, and it bubbles to a listener on an ancestor
  (probed live on Edge 154 over CDP 9222). So a read-only control inside a row surface needs no
  `pointer-events:none` workaround for the row's menu to open from it.
- What a surface-wide `contextmenu` listener DOES have to skip is text entry
  (`input, textarea, [contenteditable]`): pickers and editors mount their search boxes inside the
  card, and a right-click there is for the browser's paste and spelling menu.
- Reload recipe for the `edge-nodebug` profile when the extension id is unknown: the unpacked id is
  the `extensions.settings` key whose `path` is this repo's `dist` in
  `.debug-profiles/edge-nodebug/Default/Secure Preferences`; open
  `chrome-extension://<id>/options/options.html` over CDP and evaluate `chrome.runtime.reload()`
  there (the worker may be asleep and absent from `/json/list`), then reload the ADO tab.

## Consumers request status changes ADO rejects as "not in the list of supported values"

- SYMPTOM: New → Needs Clarification (and later → Done) failed with HTTP 400, `invalidListValue` on
  `System.State`.
- ACTUAL ROOT CAUSE (verified live on item 7996900): the request was a **User Story** while the
  mapping table had only a fixed **Task** row, so the type-keyed lookup missed and the bare status
  label (`Done`, `Needs Clarification`) was written — a state the type does not have. The org's
  User Story transitions were fully connected, so routing was not the issue. FIX: a request whose
  type has no row uses the table's first row (`RequestStateMapping.fallback`), and the fixed row is
  now **User Story** (the editor carries a saved Task row over into it).
- ADO also reports that error for a state that is not an allowed transition from the item's
  CURRENT state (the allowed list is per current state). Filtering the picker (by catalog or by
  board column) was rejected by the developer: it emptied the popup and blocked legitimate changes.
- Never filter. `changeItemState` reads the type's transition graph and writes the shortest
  allowed route hop by hop. To debug a stuck change, look for the `content/views` info line
  `cannot go from "A" to "B" directly; writing "X" → "B"`, `no "<type>" route from …` (target state
  absent on the type — check the mapping), or the `Could not read "<type>" state transitions`
  error (then it fell back to a direct write).
- To inspect a live item: over CDP 9222, `Runtime.evaluate` in the ADO tab a credentialed fetch of
  `_apis/wit/workitems/{id}` and `_apis/wit/workitemtypes/{type}`; the binding's mapping is in
  `chrome.storage.sync["bindings.queries"]` (read it from an opened options page target).
- The transition body is `transitions: {"<from>": [{to, actions}], "": [...]}`; `""` is creation
  and is ignored.

## Long-open views stop refreshing/saving: ADO sign-in expired (not a token we own)

- SYMPTOM: after hours in one tab, every refresh/save fails with HTTP 0, a CORS/"Failed to fetch"
  network error, or "invalid JSON" (a 200/203 HTML sign-in page). Reloading the page "fixes" it.
- ROOT CAUSE: the extension holds no token. Every request is a MAIN-world `fetch` with
  `credentials: "include"`, and ADO's session cookie expires (Entra token lifetime / Conditional
  Access sign-in frequency). Requests without `X-TFS-FedAuthRedirect: Suppress` get redirected to
  `login.microsoftonline.com`, which the cross-origin fetch cannot follow.
- FIX (ADR-083): `executeInPage` → `AdoSessionGuard` probes `_apis/ConnectionData` first and renews
  silently in an inactive tab, else shows the **Sign in** banner. In the Diagnostics log, filter
  source `common/ado-session` for its "Renewing…", "Renewed…" and sign-in check lines.
- Do not confuse with a STALE service worker after an extension reload ("No response from the
  worker", above) — that one says nothing about sign-in and needs a page reload.
- Live check over CDP: in the ADO tab, `fetch(org + "/_apis/ConnectionData?api-version=7.1-preview.1",
{credentials:"include", headers:{"X-TFS-FedAuthRedirect":"Suppress"}, redirect:"manual"})` — a
  401/opaque redirect or a non-JSON body means expired; `authenticatedUser.id` means signed in.

## Update parent failed with "reordering is not available"

- SYMPTOM: **Update parent** in Sprint View logged `Move of item N to parent M failed (base rev R)`
  with `reordering is not available` (source `content/views`).
- ROOT CAUSE: Update parent re-parents through `WorkItemWriteQueue.enqueueReorder`, but Sprint View
  built its queue without the optional `reorderItem` writer, whose default refuses every move.
- FIX / RULE: every view that offers the shared item commands builds its queue with
  `board-lifecycle/createBoardWriteQueue(services)`, even when the view itself never ranks (Sprint
  still offers no drag-reorder).

## Edge store publish failed with HTTP 401 at the upload stage

- SYMPTOM: the Release `publish_stores` job fails at **Publish Edge package** with
  `Edge upload returned unexpected status 401 (stage: upload)`; the GitHub release itself succeeded
  and the store report shows Edge `failed`.
- ROOT CAUSE: Partner Center v1.1 Publish API keys expire 72 days after creation. The 401 is the
  store rejecting `EDGE_API_KEY` (environment `browser-extension-stores`), not a code or workflow
  regression — `scripts/publish-edge.mjs` already sends the documented `Authorization: ApiKey` and
  `X-ClientID` headers. The Aug 3 key last worked on Oct 13 and was rejected on Nov 19.
- FIX: Partner Center → Microsoft Edge → **Publish API** → renew the expired API key; no new key is
  needed. Only if the renewal shows a different key value, store it with
  `gh secret set EDGE_API_KEY --env browser-extension-stores --repo RazMake/AwesomeAdo` (repo-owner
  account). Rerunning the failed job is refused by design; dispatch Release with
  `mode=replay_official`, the official `vX.Y` tag, `publish_edge=true`, and
  `confirm_edge_no_operation=true` (a 401 upload created no draft), then approve the environment.

## Feature Crew tags reverted to `??` after reload (roster lookup capped across the project)

- SYMPTOM: picking a crew tag on a Project Tracking person pill showed "Saving…" and succeeded, but
  every person was back to `??` after a reload. Live data (org `o365exchange`, project
  `O365 Core`) held 39 `Feature Crew` Task rosters (state Removed); one board root (8303165) alone
  had 19 duplicates, one created by nearly every reconcile, none holding any tag line.
- ROOT CAUSE: `findFeatureCrewInPage` ran a FLAT WIQL (title/type/state in `@project`), ordered by
  id and capped at `MAX_CANDIDATES = 20`, then verified each candidate's relation to the root. Once
  the project held more than 20 rosters from other boards, this board's rosters sorted past the cap,
  were never read, and every reconcile created another fresh roster — so the tags written to the
  previous one were never found again.
- FIX / RULE: the lookup is a one-hop `WorkItemLinks` query constrained to the affectedBy link type
  and `[Target].[System.Id] = <root>` (`MODE (MustContain)`), keeping only link rows whose `rel`
  and target match, deduped and sorted ascending so the OLDEST roster is always adopted. Any
  candidate cap must apply AFTER scoping to the owning item; never cap a project-wide search and
  then filter.
- CORRECTION (second report: "tagging a second person clears the first"): the duplicates were NOT
  all empty. Each tag pick under the old build wrote merged-assignees + only THAT pick into a new
  roster, so tags were scattered across duplicates (e.g. 8327955 `CSO`, 8329094 `C3`) while the
  oldest roster had none; adopting the oldest alone still showed `??`. The lookup now returns every
  verified roster for the root (oldest = primary, rest = `duplicates`); `reconcileFeatureCrewRoster`
  copies a duplicate's non-empty tag (newest duplicate first) only into members the primary leaves
  untagged, and after the primary is written/confirmed the worker renames each duplicate to
  `Feature Crew (merged into #<primary>)` with a `/rev` test op. Retiring is REQUIRED, not cosmetic:
  a still-matchable duplicate would re-inject a tag the user later clears. With >20 duplicates the
  cap retires them over successive loads. Verified live on root 8303165 (23 duplicates retired,
  `CSO`/`C3` recovered).
- Two tabs on the same board reconcile at load concurrently; ADO answers the loser's description
  PATCH with HTTP 409 TF26071 even without a rev test op. The worker retries a 409 once with a fresh
  read-merge-write. Testing tip: after `chrome.runtime.reload()`, every open ADO tab keeps the OLD
  orphaned content script until the tab itself is reloaded — reload all tabs before retesting.

## Markdown descriptions: ADO stores Markdown HTML-escaped, and its page CSS resets lists

- ADO returns a Markdown `System.Description` with `&` already escaped (`a &amp;&amp; b` inside
  code, `?x=1&amp;y=2` in link URLs, `&nbsp;` in text). `markdownInline.escapeSource` escapes
  only bare ampersands; full `escapeHtml` there showed `&amp;` in code and broke multi-parameter
  links. Keep `escapeHtml` for values that are plain text (e.g. mention display names).
- ADO's page stylesheet has `ul { padding: 0 }` and `li { list-style: none }` (confirmed live via CDP). The `li` rule beats a marker set only on the list, so each `li` must carry `list-style:inherit` inline. Without these, lists rendered as plain unindented lines
  even when the HTML was right. `MarkdownText.styleRenderedContent` restores `list-style`
  (disc/circle/square by depth, decimal for `ol`), `padding-left` and `li` `display:list-item`
  inline; this also fixes ADO's own rendered HTML.
- ADO's editor writes nested items with TABS (one tab = one level) and indents an item's wrapped
  lines under it; a line outdented past a sub-list's marker continues the OUTER item. Tables are GFM
  with `:--` alignment and `<br>` for in-cell line breaks. Revision 7 of work item 8303194 is a
  real sample of both.
