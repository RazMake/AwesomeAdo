# Changelog

All notable user-visible changes are recorded here. The package baseline is `0.1.0`; official
builds use the repository's `Major.Minor.Build` release versioning.

## Next Version

## 0.25

### New Features

- Typing `` ` ``, `'`, `"`, `*`, `_`, `(` or `[` over selected text in a title, description, or
  note editor wraps the selection (in a matching pair, or `()` / `[]`) instead of replacing it, and
  keeps the words selected.
- Project Tracking has a header **Tags** filter that works like the All Projects Catalog's: require
  or exclude tags, match any or all of them, and share the filtered board by copying its link. A row
  whose title starts with `(text)` or `[text]` shows that text as a bright tag pill after its sprint
  and assignee pills instead of in its title, and the filter offers it as a highlighted tag of its
  own.

### Bug Fixes

- Excluding a tag in the **Tags** filter (Project Tracking and the All Projects Catalog) now hides
  only the items tagged with it, plus the work beneath them. Before, any item with a tagged child
  anywhere below disappeared too, so "not External" could leave just one item on the board.
- Typing `@` at the start of a new line, or right after `(`, `[`, or a quote, in a description or
  note editor now opens the people picker; before, it only opened after a space.
- Feature Crew tags picked on Project Tracking person pills now persist across reloads and tabs, and
  picking a tag for one person no longer clears another person's tag. Boards in projects with many
  other boards' crew rosters could not find their own roster, so each tag pick was saved to a
  separate new roster. The board now finds its own roster again, recovers tags that were saved to
  those stray copies, and retires the copies (renamed "Feature Crew (merged into #…)").
- Descriptions and discussion notes now render Markdown tables with bordered, aligned columns and a theme-tinted header row (wide
  tables scroll inside the panel), show nested bullet and numbered lists at their proper levels with
  visible bullets and numbers, and keep `&&` in code and multi-parameter links intact.

## 0.24

- Project Tracking's Done header filter is now a three-state segmented control (**Recent**,
  **Only**, and **Hide**) labeled **Done items** (using your configured completed state name), so
  you can view active plus recent Done items, focus on only Done items, or hide all Done items to
  see only active work.

## 0.23

### New Features

- Sprint View Lanes can now be parent area paths as well as leaf ones. Each lane matches its exact
  area path only, so choosing `A` and `A\b` shows work in `A` and `A\b` but not in `A\d`, and the
  Lanes filter lists child paths indented under their parent so the hierarchy is visible.
- Sprint View's past-sprint **Move (non DONE) items to** command now lets you choose which board
  columns to move work from and which people's work to move. Every column before Done and every
  person start ticked, Done can never be chosen, and live counts show exactly how many items each
  choice would move before you confirm.

### Bug Fixes

- Projects Catalog's `+` and `−` buttons now expand or collapse one tree level per click, like
  Project Tracking, instead of opening or closing the entire tree at once.
- **Update parent** now works in Sprint View; it previously failed with "reordering is not
  available".

## 0.22

### New Features

- Consumers View links now carry the current mode (consumers or requests) and every header filter,
  including both **By state** filters, so a bookmark reopens the exact board; in the requests list
  the header `+` opens request descriptions, then discussions, just as `−` closes them.
- Consumers View lays contacts out across wrapping rows, and while showing consumers a **By state**
  filter keeps only consumers **Waiting for answers**, **With untriaged requests**, or **With
  committed requests** — pick one, press the lit button to clear it, and its tooltip names what is
  being shown; the requests list is never narrowed by it. While showing the requests list, its own
  **By state** filter keeps only requests in the ticked request states, and each state also has a
  **NOT** button to leave that state out (for example, New or Accepted but not Rejected); press the
  lit button to clear it, and consumer cards are not affected. The **Consumer** filter is now **By name**,
  and the mode button reads **View consumers** or **View requests**, always blue (darker while
  showing consumers). Request states are mapped in the view settings with the same table as
  the Azure DevOps tab — the **User Story** type's ADO states placed under the fixed **New**, **Needs
  Clarification**, **Accepted**, **Rejected**, and **Done** columns — and keep those choices'
  colors, with the mapping included in shared configuration. Every request state is always offered
  and a request can be moved from any state to any other, whatever its work item type: the mapping
  applies to every request, and when the Azure DevOps process does not
  allow the change directly, the request is moved through the required intermediary states for you,
  and a status left unmapped writes the state named like it. Consumer
  cards show a yellow **Open questions** count aggregated across every
  `PendingQuestions` User Story child whenever at least one question remains open. Those stories and
  all of their question tasks stay out of both view modes, with Closed, Resolved, and Removed tasks
  excluded from the count. Every new consumer automatically gets a tagged Pending Questions child
  in the same area and the **O365 Core** iteration. A consumer's right-click menu also offers **Add
  new question**, right below **Add new request**: it asks for a short question and optional
  Markdown details, and files them as a Task under the consumer's newest Pending Questions story.
  Consumer cards omit both the feature-request and
  open-question badges when their corresponding count is zero. The Open questions pill uses a hand
  cursor and opens or closes the active question tasks from every Pending Questions story; the
  view's `+` and `−` buttons include those question lists as their second tree level. Each
  question shows an editable status — **Open**, **In Progress**, **Answered**, or **Removed** —
  mapped from Task states in the view settings with the same table as request states; Answered and
  Removed questions no longer count as open.

### Bug Fixes

- Adding a request without a description now explains that every request needs one instead of
  pointing to an empty diagnostics log.
- Views left open for a long time no longer start failing to refresh or save once your Azure
  DevOps sign-in expires: AwesomeADO checks your sign-in before talking to Azure DevOps and renews
  it quietly in a background tab, or, when that is not possible, shows a banner with a **Sign in**
  button so you can sign in again and carry on in the same page.

## 0.21

### New Features

- Consumers View shows each consumer's own tags as pills after its name and lets you add or clear
  those tags from the consumer's right-click menu, with suggestions from every loaded consumer to
  reuse existing spellings. It also lets you add to the
  board without leaving it: **Add new consumer** (on the view title's
  right-click menu, and the **Add Consumer** button beside **Show consumers**, enabled while the
  consumers are shown) asks for the service name, a unique ClientId, the scenario, any number of
  details, and contacts whose aliases are filled in from the Azure DevOps directory as you type
  their names; **Add new request** (on a consumer's right-click menu) asks for a title, a Markdown
  description, and the date it is needed by. Each field's guidance shows inside it until you type.

## 0.20

### New Features

- Pasting an image (such as a screenshot) into a description, a note, a marker reason, or the new
  work item form now works in every enhanced view: the image is saved to Azure DevOps and embedded
  just as ADO's own editor does, and **Save**/**Create** waits until the image has finished saving.
  If you cancel or close the edit without saving, the pasted images are removed from Azure DevOps
  again.
- Newly added Primary work starts in the sprint selected in the current view; views without a sprint
  selection use the team's current sprint.

### Bug Fixes

- The new work item form keeps **Create** disabled until the item has been created, so typing while
  it is being created can no longer enable a second click that creates a duplicate.

## 0.19

### New Features

- Sprint View bindings can choose whether the Project dropdown shows only each project's parent
  chain or also includes its deliverables — the direct child level of a type marked as Project, or
  otherwise the closest planning level above Primary work; existing and new bindings default to
  **Show Projects Only**.

## 0.18

### New Features

- Every enhanced view's item right-click menu offers **Update parent**: enter (or paste — a copied
  work item ID or URL is filled in automatically) the new parent's ID, confirm the resolved item by
  its type icon and title, and press **Set** to move the item under it; the view reloads to show the
  new hierarchy.
- Assigned users can be cleared directly from assignee chips in every enhanced view, and tag-enabled
  assignee chips offer a **??** choice that clears the current tag. Assigned names now use brighter
  primary text in every view, and the name and its × sit vertically centered in the chip.
- Collect work items across every enhanced view: right-click any item and pick **Start collecting
  work items** to collect it, then Ctrl+click more items to add them (the item's type icon pops up beside the pointer to confirm each
  addition; already-collected items stay put) — even after switching
  to another query. While collecting, an item's right-click menu offers **Collect current item** or,
  for an item already collected, **Remove current item**. A collection
  keeps running across views, tabs, page reloads, and your other
  signed-in browsers, so you can start it in one place and finish it in another; ending it anywhere
  ends it everywhere. A floating counter appears right beside where you started collecting and shows
  how many are collected: left-click it to view the collected items (open any item by its `#id`,
  remove it with its red ×, use **Copy IDs** / **Copy URLs**, and press Escape to close), right-click
  it to copy IDs, copy ADO links, or end collection (Escape also ends it when the list is closed), and drag it anywhere convenient. Its position is
  remembered across sessions and synced across browsers.
- Consumers View now opens on one list of every shown consumer's feature requests, each tagged with
  its consumer and showing its **Needed by** date (your configured ETA field), Status, description,
  Discussion, and right-click menu. Drag requests to rank them (saved to the backlog order like
  Project Tracking), or pick **By ETA** from the top-right ordering glyph to sort by date instead.
  The **Show consumers** button beside `+` / `−` switches to the consumer cards, which start closed
  with their request count (press it to show that consumer's requests) and keep a fixed order; the
  choice is remembered per query and synced across your browsers. New **Consumer** and **Tags**
  header filters (in the page URL, like Area) narrow the consumers in both modes and show only their
  requests; with consumers picked, the list drops the consumer tags. Area paths — the binding's
  **Request area paths** and the header **Area** filter — now narrow only the feature requests;
  every consumer stays listed, and each consumer card's request count reflects the filtered requests.
- Ctrl+click (Cmd+click on macOS) **Refresh** in any enhanced view for a completely fresh start: it
  forgets everything the page remembered — opened discussions, recent-note dates, people and
  @-mention lookups, and the shared team configuration — and re-reads it all from Azure DevOps, even
  when the button is showing that the last refresh failed.

### Bug Fixes

- The All Projects Catalog now offers the same add commands as Project Tracking on every row — for
  example **Add deliverable** on a Feature beneath an Epic — instead of only on the top-level rows.
- The box an add command opens now names the new item the same way the command does — **Add
  deliverable**, **Add project**, or **Add work** for **New work identified** — instead of by its
  work item type (such as "Add User Story"), in the All Projects Catalog and Project Tracking. The
  box's description still says which type the item is created as, and a nested row's box now
  creates the same type the command promises.
- Enhanced views always show a query's current results. After a query was edited outside the
  extension (for example to change which work item types it returns), some browsers kept showing the
  old list in the enhanced view while Azure DevOps's own view was already up to date. Discussions,
  re-parenting, query cleanup, people and @-mention search, backlog order, and publishing the team
  configuration likewise always read the latest version from Azure DevOps.
- Loading or refreshing a query no longer re-saves an unchanged team configuration every time.
  Those repeated saves could exhaust the browser's sync write limit, after which picking up team
  configuration changes failed with **Could not pull team configuration**.

## 0.17

### New Features

- Project Tracking and the All Projects Catalog name their create commands from your configured
  hierarchy: the top type offers **Add deliverable** or **Add project**, depending on whether you
  marked it as a **Project** or an **Objective** in Options' work item type hierarchy; the last
  planning type above your Primary work offers **New work identified**; and any planning type in
  between offers **Add deliverable**. Primary work offers no create command.
- The **Tag with** blocker and interrupt commands now appear only on Primary work items, in both Project Tracking and Sprint View.

### Bug Fixes

- Project Tracking now hides every item whose Azure DevOps state is mapped to your abandoned
  (last) board column, such as a user story in "Cut", instead of only items in "Removed".
- Fixed the sprint list on Project Tracking and Sprint View sometimes showing another team's
  sprints. A stale cached read of the shared team configuration could silently swap back to a
  previously configured team; team and sprint configuration reads are now always fetched fresh.
- When Azure DevOps refuses a change to a work item field (for example a state change blocked by a
  process rule), the Diagnostics log now records Azure DevOps' own explanation instead of a bare
  "HTTP 400".

## 0.16

### New Features

- New **Consumers View** for tree queries whose top item groups consumers: each consumer opens onto
  its feature requests, showing the consumer's type and title and each request's status, type, and
  title. Each consumer is one outlined card that, where its description says so, names the service
  behind it with its client id and lists its contacts one per line with their roles. Descriptions
  are read even when people have edited them by hand — extra text, other heading styles, tables,
  email addresses, mentions, and roles written before or after a name are all understood. Add a
  contact found in Azure DevOps, swap a contact for someone else, set their role (M1, M2, M3, DEV,
  and PM are always offered, alongside any role already on the board, and **Add new role** creates
  another), or remove them with the bold red × on their pill, right on the card, and the consumer's
  description is updated to match; a description written as rich text shows its contacts read-only,
  with a tooltip saying it has to be Markdown to be editable. Right-click anywhere on a card for its
  menu; its description, discussion, and — while it is expanded — its requests open below the card.
  Show only the consumers in the area branches set in the query's binding (**Consumer area
  paths**), including their descendants, and narrow them further with the header's Area filter
  (kept in the page link, so a shared link opens the same filtered board); a shown consumer always
  lists all of its requests. The header's − closes open descriptions first, then open discussions,
  then the tree one level at a time, and + opens the tree one level at a time. Refresh in place,
  drag to reorder consumers, and reorder requests within a consumer or move them to another
  consumer, keeping the same backlog order as Project Tracking. The view heading shows the root
  item's title in its Azure DevOps work item type color. Every item also exposes its description
  from a type-colored `?`, opens Discussion from its work item type icon, supports adding and
  editing notes, and offers the complete **View all notes** popup.
- **Sync projects to Favorites** now protects the favorites you already have. It replaces only the
  links in the chosen folder and never touches its subfolders. Before changing anything, it asks
  for confirmation, naming the folder and listing the existing favorites the sync would delete
  (ones not being re-added) so you can tick any to keep; **Cancel** leaves Favorites unchanged. When it finishes, the popup lists
  every favorite it removed — by name, with the link on hover — so you can tick any you want back
  and restore them before closing it. The command always appears in the catalog title's right-click
  menu, but stays disabled, with the reason as its tooltip, until a folder is set, Favorites access
  is allowed, and the folder is safe to change; the popup checks again before syncing and offers
  **Open Options** when something needs fixing. In Options, the **Favorites path** warns that
  syncing replaces that folder's favorites, refuses the Favorites bar itself and malformed paths,
  and can't be edited until you choose **Allow Favorites access**, after which it suggests your
  folders as you type.
- Sprint View's card description popup (the `?` beside the ID) is now about 30% wider, so longer
  descriptions, tables, and code need less scrolling.

### Bug Fixes

- Project Tracking's **Assigned To** filter now offers everyone assigned to any item, including
  Features and other planning items, and selecting a person shows the items they own even when none
  of those items' children are theirs. Reassigning an item now updates the filter's people and the
  filtered tree straight away instead of keeping the previous assignee until a refresh.
- Sprint View card **Assigned To** and `?` popups now open visibly even for cards near the bottom of
  a lane or elsewhere along the horizontally scrolled board.

## 0.15

### New Features

- Sprint View parent cards now show a distinct **Sub-items: completed/total** badge for primary
  descendants in the same sprint. Open it to find related cards, including those hidden by filters,
  and jump to visible cards with an immediate three-second highlight that stays bright before fading.
  Both Sub-items and
  child badges explain completed and total counts in
  their tooltips.
- Configuration Sharing now has an **Advanced** query table showing up to ten configuration items
  before scrolling, ordered by newest modification first, with ID, name, modification date/time, and
  last editor. A prominent loading row appears while waiting for Azure DevOps and while
  configurations are being fetched, instead of
  making the connected item look like the only result. The connected item has a highlighted active
  marker and bold name; selecting another row's muted marker switches connected browsers using the
  same browser sync account. The query ID is included in shared configurations and file
  export/import. **Export Connection** has been removed; full export/import remains available.
- Project View keeps the sprint dropdown available when sprint filtering is off and subtly outlines
  pills matching the selected sprint without hiding items from other sprints.
- Project Tracking now accepts drops directly onto parents, including empty or collapsed ones,
  to move an item inside and change it to the appropriate child type.

### Bug Fixes

- Project Tracking no longer shows an expand arrow when every child row is hidden by the current
  filters.
- Project View's assigned-to pills now use brighter names for easier reading in dark themes,
  while "Unassigned" keeps its muted color.
- Expanded cards in the Sprint View's Done column now keep their priority read-only.

## 0.14

### New Features

- All Projects Catalog rows with a query now offer **Clear project query**. It deletes the query
  before removing its link from the item, leaving the link intact if deletion fails. Progress and
  failures stay visible, and query links with trailing slashes are correctly cleared.

### Bug Fixes

- **Sync projects to Favorites** now includes linked queries at every hierarchy level selected by
  the active tag filter, including collapsed branches, and skips items without queries. The
  **All Projects Catalog View** Favorite preserves the exact current URL, including tag filters.

## 0.13

### New Features

- All Projects Catalog can **Sync projects to Favorites** from its title's right-click menu. The
  destination contains one Favorite per currently filtered project with a query, followed by a link
  back to the filtered catalog. Missing queries offer Continue/Cancel; a missing destination offers
  Set/Cancel and opens that catalog's binding. The personal folder path has autocomplete, is relative
  to Favorites bar / Bookmarks bar, follows your browser account across machines, and is included in
  configuration file exports but never shared with your team. Sync replaces the destination's entire
  contents, including subfolders.
- The All Projects Catalog View's tag filter is now shareable straight from the address bar. The URL
  carries the tags you required, the ones you ruled out, and whether a project must match all of them
  or any — e.g.
  `https://dev.azure.com/org/project/_queries/query/{query-id}?tags=platform,api&notTags=docs&tagMatch=all`
  — and it keeps itself up to date as you tick, exclude, and clear tags, so copying the address
  always hands someone the board you are looking at. Opening such a link starts on that condition,
  which stays yours to change from the moment the board appears. Tag names are matched however they
  are cased, and a tag the query does not wear is simply dropped.

### Bug Fixes

- Project Tracking, Sprint View, and All Projects Catalog now keep header button labels intact when
  the window is narrow, moving complete controls onto additional rows instead of stacking words or
  squeezing buttons.

## 0.12

### Bug Fixes

- Sprint View and Project Tracking now agree that an Interrupt is accepted only when its current
  lifetime has a note starting with the configured acceptance tag. Project Tracking now shows that
  reason even when acceptance finishes loading after the board or predates the view's Updates
  window; acceptance reasons no longer show an extra colon after the tag. **View all notes** now
  loads the complete discussion consistently in every enhanced view.

## 0.11

### New Features

- Sprint View now has a **Clear all filters** button in its pills row. Right-click **Unassigned** to
  filter unassigned work OUT; a bottom-left-to-top-right diagonal crosses the outlined pill while
  that opposite filter is active.
- Project Tracking now has a **Show only Done** button immediately before **Assigned To**, using
  your configured name for the fourth board state. Turn it on to show all work in any Azure DevOps
  state mapped there, including older completed work hidden from the normal view, with the planning
  context above it; turn it off to return to the normal view.

### Bug Fixes

- Project Tracking now reliably keeps a dragged item where it was dropped when its siblings mix work
  item types such as Bugs and User Stories, including items that Azure DevOps has not ranked yet.

## 0.10

### Bug Fixes

- Work-item type colors now stand out more clearly against Dark theme backgrounds in every enhanced
  view, while keeping Azure DevOps' original hues on Light and Blue themes.

## 0.9

### Bug Fixes

- Sprint View's team pills now report where a person's work actually sits on the board for the
  selected sprint under the current Lane and Project filters. The grey counter is the person's cards
  in the **Queue** column and the blue one their cards in **Active**, so a finished sprint reads as
  zeros instead of a running total, and work in a state the board has no column for — Removed or
  Cut, say — no longer inflates anyone. The Unassigned pill appears only when unassigned cards are on
  the board.
- Sprint View no longer shows a card for work assigned to someone outside the configured team. Such
  an item is kept only to reach a team member's work beneath it, so it now stays as that card's
  parent context and is left out of the lane totals, column counts, and Lane and Project choices.

## 0.8

### New Features

- Sprint View is now shareable straight from the address bar. The URL carries the sprint you are on
  and the people you filtered to — e.g.
  `https://dev.azure.com/org/project/_queries/query/{query-id}?sprint=Sprint%2042&assignedTo=jdoe` —
  and it keeps itself up to date as you pick a sprint or select people, so copying the address always
  hands someone the board you are looking at. Opening such a link starts on that sprint with those
  people already selected. `sprint` takes a sprint name or a full iteration path; `assignedTo` takes
  a comma-separated list of aliases, sign-in addresses, or display names, plus `unassigned` for
  unassigned work. A sprint your team's window does not hold falls back to the current sprint, and
  anyone not on the team leaves the filter open; everything stays yours to change from the moment the
  board appears.

## 0.7

### Bug Fixes

- Project Tracking's expand and collapse controls now move through one hierarchy level per click,
  including boards with several planning or Primary-work levels. Expand reaches notes only after
  every row level is open; collapse closes notes and descriptions first, then row levels in reverse.
- Configuration import now refuses marker comment tags that duplicate another well-known marker and
  asks which value must change before saving anything, so marker notes cannot become ambiguous.

## 0.6

### New Features

- Sprint View cards can now be dragged between rows as well as columns: dropping a card in another
  row moves it to that row's area path, and a diagonal drop changes its state and area path together.
  The destination row and column are both highlighted while you drag.
- The Project Tracking board has a new **Assigned To** filter beside the area filter. It offers only
  the people doing the delivery work — not the owners of the planning levels above it — and shows each
  person's Feature Crew tag, so you can narrow the board to one person or to several at once. A row
  stays when the person is on it or on anything beneath it, so picking someone who only ever appears
  on tasks still shows the work those tasks belong to.
- The Project Tracking area filter now clears in one press: click it while it is lit and the filter
  is gone, the same way every other filter on that header behaves. It is also set further from the
  sprint picker, so the sprint's own filter toggle no longer looks like it belongs to the button on
  its left.
- The All Projects Catalog View's tag filter now narrows the board as you build the condition,
  instead of waiting until you close the dropdown, so you can see what each tag leaves behind while
  you pick the next one. Once filters are active, pressing Tags clears them in one step; the dropdown
  no longer carries a separate Clear button.
- Adding a project from the All Projects Catalog View now asks which sprint it starts in, opening on
  your team's current one. The per-query "Iteration path" setting is gone: a sprint moves every two
  weeks, so a saved answer was stale far more often than it was right.
- Enhanced-view header actions are now arranged around how they are used: the All Projects Catalog
  keeps Tags beside a rightmost Refresh; Project Tracking starts with Sprint, then expand/collapse,
  and ends with its filters plus Refresh; Sprint View keeps Lane, Project, and Refresh at the right.
- The **Project query folder** box in Query Bindings now fills almost immediately instead of stalling
  on a long scan of every saved-query folder in the project. It offers the top of the folder tree
  right away and fetches what is inside a folder only when you type or pick it — and only when that
  folder actually holds more. A small spinner now sits at the end of the box, so you can see it
  filling even while the suggestion list is open.

### Bug Fixes

- Project Tracking filters no longer leave unrelated childless planning items pinned at the top of
  the board. They now obey every active filter except Sprint, showing only matching work and the
  planning chain that leads to it.
- Publishing team configuration no longer fails when an unrelated edit advances the connected work
  item's revision at the same moment. A competing configuration publish is still reported as a
  conflict instead of being overwritten.
- Sprint View no longer reorders cards. Dragging a card within a column used to save a backlog
  position derived from what the board happened to be showing, which could quietly change the order
  of items on the Project Tracking board that were never on screen together. Card order now comes
  from the ordering picker in the header, and arranging work by hand belongs on the Project Tracking
  board.
- Sprint View now expands groups added to an Azure DevOps team, so the people inside those groups
  appear as team-member pills and their work stays visible on the sprint board.
- Dragging a row on the Project Tracking board no longer loses drops. Releasing over a spot no row
  owns — the indentation beside an open branch, most often — used to end the gesture with the
  insertion line still on screen and nothing moved. The drop now lands wherever that line was
  showing.
- The "Project query folder" setting now suggests folders several levels deep while keeping every
  Azure DevOps request within its supported limit. All folders found across three rounds participate
  in autocomplete, a loading indicator makes it clear when that list is not ready yet, and any path
  cut off by the textbox shows its complete value on hover.
- The ETA on finished work is now read-only on the Project Tracking and Sprint boards. It had stopped
  being a forecast and become the record of what was promised, so an accidental edit there quietly
  rewrote whether the item landed on time.
- Sprint View now recognizes an accepted Interrupt from its Discussion comment even when Azure
  DevOps omits that comment from the item's update history, so a valid current-lifetime acceptance
  marker paints the solid accepted pill instead of the outlined unaccepted one.

## 0.5

### New Features

- The Project Tracking board can now be bound to a query rooted at any of your planning levels, not
  only the top one. Teams that do not use Epics — or that track a single feature, milestone or
  scenario on its own board — no longer get turned away. Anything you configured as planning context
  above your delivery work is accepted, and the message shown for a query rooted at the wrong kind of
  item now names the types that would work.
- Adds All Projects Catalog View: bind it to a query that returns several top-level items and you get
  one row per project, each opening into its own tree of child items with their child counts. Every
  row — the project and all the work beneath it — shows who it is assigned to, editable right there
  from the same searchable people picker the Project Tracking board uses, and ends with its ETA, so a
  project's date can be read against the dates of the work it depends on; set or clear any of them
  from the date picker at the end of the row. Work item types you have not given an ETA date field
  leave that column empty rather than showing a date nobody can set. Rows alternate between two background shades so a long
  tree stays easy to follow, highlight under the pointer, and highlight more strongly while you hold
  Ctrl+Shift+Alt — the same as the Project Tracking board. Clicking a row does nothing: everything a
  row can do, including opening it in Azure DevOps, is in its right-click menu, so a stray click
  while scrolling or dragging can no longer navigate you away.
  Expand or collapse everything at
  once, re-sort the whole board from the header, refresh it
  in place without losing what you had open, and narrow it with a tag filter that lists every tag
  used anywhere in the results and offers a search box for finding one quickly. The filter builds a
  real condition: tick the tags a project must have, switch between "any of them" and "all of them",
  and mark tags it must NOT have — a project that uses an excluded tag anywhere beneath it drops out
  of the list. It also keeps up with your edits, so a tag you add or clear from a row's menu appears
  in — or leaves — the filter straight away. A tag that every project carries is the query's own
  condition, so it is left out of the filter. Tags are not repeated on the rows themselves, keeping
  the list narrow and readable. The dropdown stays open while you build the condition, so ticking one
  tag no longer ends the click you were in the middle of; the board narrows once you leave the
  dropdown — press Tags again, click the board behind it, or press Escape. Reopening picks up the
  condition already in force so you can adjust it, and Clear inside the dropdown puts the full
  catalog back.
  Each catalog can override the tag, the area and iteration paths new projects start in, and the
  folder used for project queries. The settings open already filled in from the query you are binding
  — its own tag filter and the folder it lives in — and the path and folder boxes suggest the real
  area paths, iterations, and query folders in your project as you type, matching anywhere in the
  path.
  Right-click the view's title to copy the query's link or add a new project: a title box opens at the
  top of the list and the project is created as your first configured work item type, already tagged
  so the query returns it, and under the area and iteration paths set on the binding. While the board is sorted
  by importance you can also drag a project by its title to re-rank it in the team's backlog.
- Adds a right-click menu to every row of the All Projects Catalog View: copy the item's ID or link,
  open it in Azure DevOps, rename it, rewrite its description, and read or add to its whole
  discussion. Projects can also be tagged from a list of the tags already in use (or a new one you
  type), have a tag cleared again — never the one that keeps the project in the query — be given
  their own tracking query, be marked completed, and gain a new milestone or phase: the same command
  the Project Tracking board offers on its title, so a title box opens at the top of the project's
  own level and the item is created under it, in the project's area and iteration.
- Adds Add work item to the All Projects Catalog View, on the lowest planning level — the item whose
  children are the work your team tracks. It opens a form in the middle of the window, headed by the
  parent the work is being raised under, rather than a title box, because work found mid-flight
  rarely belongs exactly where its parent sits: type a title and a description, and it opens already
  assigned to you, in the parent's area path and in your team's current sprint, each one changeable
  before you create it. The description takes Markdown, @-mentions and pasted links just like every
  other box you write in. Area path and Sprint use the extension's own dropdowns, so the list of
  choices follows your theme instead of appearing as a stark system list; Area path offers only the
  areas work is actually filed in, shortened to just enough of the path to tell them apart. Interrupt
  is the coloured tag itself: click it to mark where the work came from and it lights up exactly as
  it will look on the boards. If it is being accepted into the sprint, tick Accepted beside it and
  say why — that reason is required, takes Markdown too, and is recorded on the item as a note
  carrying your team's own acceptance marker, so the boards count it as an accepted interrupt.
  Everything is saved in one go, so the item is never briefly missing its sprint, its owner or its
  tag.
- Adds Create Project Query: one click gives any item in the catalog — a project, or a milestone or
  phase beneath one — its own Azure DevOps query covering it and
  everything beneath it, saved in the catalog's configured query folder, linked from the item itself, and
  already set up to open in Project Tracking View. Opened in Azure DevOps it is readable on its own —
  it shows title, assignee, state, target and due dates, tags and iteration, ordered by assignee, and
  it leaves out removed work and anything linked in from another project. It is offered only while
  the item has no tracking query yet. A query you linked to the item yourself in Azure DevOps
  counts as its tracking query too: the catalog now shows the link on that row and opens it, instead
  of treating the item as having none. Every row in the tree carries that link, so a phase with its
  own board is one click away from the project that owns it.
- Adds Mark completed, on both a catalog row and the Project Tracking View title: it sets the project
  to the last state of its configured board and asks whether to delete its tracking query too,
  removing the query, its link and its AwesomeADO setup together so nothing stale is left behind.
  When your team shares one configuration, that removal now reaches the shared configuration as well,
  so the deleted query's setup does not return on the next sync and pile up there over time. A
  query AwesomeADO did not create is never deleted — it says so and leaves it alone. If
  Azure DevOps could not be asked which query a project owns, it now says so rather than telling you
  there is nothing to clean up — and Create Project Query waits too, instead of risking a second one.
- You can now add work straight from the Project Tracking board. Right-click the project title for
  "Add new milestone/phase", or right-click any item whose children are the work your team tracks for
  "New work identified". Either opens a box at the top of the list you are adding to, asks only for a
  title, and tells you what the new item inherits — its parent, its area path and its sprint. It is
  created as the first work item type your configured hierarchy allows underneath, appears at the top
  of that list straight away, and is ranked there so it stays put. The new row shows what Azure
  DevOps itself filled in — its priority, its starting state — right away, instead of blanks that
  only fill in on the next refresh.
- Sprint View's Lanes and Project buttons now say what they narrow: hovering them reads "Filter by
  Area Path" and "Filter by planning items" instead of repeating the button's own name. The Lanes
  tooltip keeps saying that once you pick something, rather than switching to a list of your picks.
- Sprint View's **Change area path** now offers everywhere you might want to move an item, not only
  the lanes that already hold work: every default area path set on the query binding — even an empty
  one — plus every path your tracked work sits in, including a parent path that has work beneath it.
- In **View all notes**, where marker notes and ordinary ones are read together, each marker note now
  carries a small dot in that condition's own colour between the timestamp and the text, so the two
  are still easy to tell apart now that the token is hidden.

### Bug Fixes

- The Query Bindings settings now open straight away instead of sitting blank while Azure DevOps is
  read; the suggestion lists fill themselves in a moment later. The query folder box also reaches the
  whole project now: Azure DevOps only hands over the top of a large query hierarchy, so the folders
  inside one are looked up as you type your way into it.
- Fixes milestones disappearing from the Project Tracking board as soon as the page was reloaded: a
  milestone or phase with no work under it yet was hidden, so the board that offers to add that work
  could never show it. An empty milestone now stays on the board whatever sprint you are filtered to
  — nobody schedules a milestone into a sprint — and one that has picked up work is narrowed by that
  work as before.
- Fixes drags that were silently thrown away on the Project Tracking board: dropping an item right at
  the line between two rows — which is where you aim to land above or below one — could do nothing at
  all, with no error and the insertion line still showing.
- The Project Tracking board's stronger row highlight now needs Ctrl+Shift+Alt rather than
  Ctrl+Shift, which collided with everyday browser and Azure DevOps shortcuts.
- The bookkeeping token AwesomeADO puts at the front of a Blocked, Blocked-by-another-team or
  Interrupt note (`[BLOCKED]`, `[ACCEPTED]`, whatever your team configured) is no longer shown
  anywhere. You never see it reading a note, and you never see it when you open one to correct it —
  it is added and kept behind the scenes, so fixing a typo can no longer un-mark a note or quietly
  turn an accepted Interrupt back into an unaccepted one.
- A marker pill that cannot open its notes now says why on hover — no comment tag configured for that
  condition, no notes on the item, or nothing in the Updates window carrying the token — instead of
  looking clickable and doing nothing. The same reason is recorded in the diagnostics log.
- Fixes right-click menus opening partly off the bottom of the window, which put their last commands
  out of reach depending on exactly where inside a Sprint View card you clicked. A menu too tall to
  open above the pointer now slides up until all of it is on screen.
- Fixes an Interrupt that has not been accepted yet losing its outline on Sprint View and Project
  Tracking cards, so it no longer looked like the pill offered in the right-click menu. Every marker
  pill is now drawn identically wherever it appears — on a card, in a menu, or in the new work item
  form — while a raised Interrupt and an accepted one stay clearly different from each other.
- The default comment tokens for Blocked, Blocked-by-another-team and Interrupt are no longer
  identical out of the box (Blocked-by-another-team now starts as `[BLOCKED!]`), and the Marker tags
  settings now reject a comment tag that duplicates another condition's — two conditions sharing one
  token meant a note could only ever be attributed to one of them.

## 0.4

### New Features

- Shows the AwesomeADO release version discreetly in the lower-right corner of every enhanced-view
  header, so a bug report can name the version it came from. Clicking it opens the extension's store
  listing, where you can check for a newer release.
- Adds a Quick Bootstrap link to Configuration Sharing: one copyable Azure DevOps link that opens an
  enhanced query already pointed at your team's shared configuration, so a teammate can be set up
  over Teams or email without exporting or importing anything. It appears only once you are
  connected to a configuration work item and have at least one enhanced query.

### Bug Fixes

- Fixes edits being refused after you add or correct a note: adding a note counts as a change to the
  work item in Azure DevOps, so every later change to that item — its title, description, sprint,
  area path, status, assignee, ETA or priority — was rejected until the page was reloaded.
- Fixes the same problem after dragging an item to a new position or parent, which could also leave
  later edits rejected — on the item you moved and, when a drop renumbered a whole level, on other
  items in it that you never touched.

## 0.3

### New Features

- Makes Sprint and Project Tracking filters evaluate only Primary work, while preserving arbitrarily
  deep planning context and showing the complete implementation-detail tree beneath matching work.
- Adds a color-matched count to every Sprint View column heading, showing how much Primary work sits
  in that column across all lanes and staying readable while the headings are stuck to the top. Lane
  totals now match those counts exactly.
- Tells you when the filters have hidden everything in Sprint View and Project Tracking, instead of
  leaving a blank area that looks like the view failed to load. The diagnostics log records the
  filter selections that emptied the board, so an empty board can be explained after the fact.

## 0.2

### New Features

- Introduces Sprint View, a team-focused lane-by-status board with sprint, Lane, Project, team
  member, marker, and recent-activity filters; query-folder breadcrumbs; work counts; configurable
  ordering; compact completed cards; child progress; and drag-and-drop state and rank changes.
- Adds complete Sprint planning actions for titles, descriptions, sprints, area paths, assignees,
  ETAs, priorities, discussions, blockers, child completion, and child ordering. Teams can also
  track and accept Interrupts with a reason, and safely move the visible assigned work from a past
  sprint to a current or future sprint after reviewing a Lane-and-assignee summary.
- Adds per-query default Sprint Lanes and team-shared Lane selections for each sprint, with searchable
  area-path setup, multi-select filtering, reset-to-default, and import/export support.
- Adds a Primary work classification that distinguishes independently trackable delivery from
  planning context and implementation details. Sprint View and Project Tracking use it to keep
  delivery work prominent while retaining the surrounding hierarchy and compact child rollups.
- Makes the Azure DevOps organization and project editable, persistent settings. Configuration can
  now use any open Azure DevOps tab, remains available when no tab is open, and clearly disables only
  the controls that need live Azure DevOps access. When team sharing is connected, the Azure DevOps
  configuration you change on the options page now reaches the shared configuration before an open
  view can pull the old values back, so it stays saved. Your theme and default view are yours alone:
  they follow you across your own devices and are saved in your configuration file, but they are
  never sent to your team, never replaced by a teammate's, and never changed by opening a query
  someone shared with you. Importing a configuration file still applies only to this device, so a
  file can never push itself into the team you are moving away from.
- Expands team sharing with connection-only exports and shareable query links. Teammates can follow
  live shared configuration without replacing their own query list, while people outside the team
  receive a read-only enhancement for only the shared query and keep their own settings untouched.
- The per-query view settings no longer need a Save button. Choosing a view type or changing any of
  its settings is kept straight away, the way the rest of the options page already worked, so
  settings can no longer be lost by leaving the page. A view that still needs a required setting is
  not stored until you fill it in, and the page says which one it is waiting for.

### Bug Fixes

- Fixes clearing a date, such as an ETA, on any enhanced view. Azure DevOps was being asked to set
  the field to nothing at all instead of to empty it, and rejected the change, so the date stayed on
  the item and the edit was reported as failed.
- Refreshing a board now clears the "Couldn't save" warning. The board has just been re-read from
  Azure DevOps, so what it shows is the truth and the earlier warning no longer applies; a change
  rejected after the refresh still raises it again.

## 0.1

### New Features

- Initial release for Chrome and Microsoft Edge, adding per-query enhancements to hosted Azure
  DevOps at `dev.azure.com` and `*.visualstudio.com`, with synced query bindings, top-bar controls,
  and session-only switching between AwesomeADO and the standard view.
- Introduces the Project Tracking board: a theme-aware hierarchical view with sprint, area path,
  Feature Crew, recent activity, and blocker filters; configurable ordering; refresh; and compact
  child rollups.
- Supports inline work-item updates for status, priority, assignee, ETA, sprint, area path, title,
  description, and blocker markers, plus drag-and-drop ordering and hierarchy changes with
  conflict-aware Azure DevOps writes.
- Displays and edits Azure DevOps discussions and descriptions with sanitized rich text,
  screenshots, Markdown shortcuts, `@`-mentions, and a maximizable View all notes surface.
- Adds Azure DevOps configuration for teams, areas, work-item mappings and hierarchy, ETA fields,
  marker tags, sprint windows, and per-query Project Tracking behavior.
- Provides Dark, Light, and Blue themes, plus Follow Azure DevOps, consistently across options,
  enhanced views, menus, controls, and status indicators, including live Dark and Light updates when
  following Azure DevOps.
- Supports configuration import/export and team sharing through an Azure DevOps work item, with
  automatic pulls and explicit conflict-aware publishing.
- Includes a device-local Diagnostics log with source and error filtering that keeps query names and
  customer data out of exported diagnostics.
