# tag-selection

Shared tag filtering for enhanced views that let a reader narrow their board by Azure DevOps tags —
the All Projects Catalog, Project Tracking, and the Consumers View.

## `tagCondition.ts`

| Export                                                    | Purpose                                                                          |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `TagCondition`                                            | `{ required, excluded, matchAll }`, every key lower-cased.                       |
| `emptyTagCondition()`                                     | A condition that narrows nothing.                                                |
| `isEmptyTagCondition(condition)`                          | Whether the condition narrows anything.                                          |
| `tagKeys(item)`                                           | An item's tags trimmed, blank-free, and lower-cased.                             |
| `TagKeysOf`                                               | `(item) => keys` — what an item answers a condition with.                        |
| `tagsInUse(items, excluded?)`                             | The distinct tags worn by `items` (first spelling wins), sorted.                 |
| `carriesRequiredTags` / `carriesExcludedTag`              | One item against each half of a condition (optional `keysOf`).                   |
| `matchesTagCondition(item, condition)`                    | The item's OWN tags satisfy the condition (for flat lists).                      |
| `describeTagCondition(condition)`                         | A one-phrase description for diagnostics logs.                                   |
| `pruneTagCondition(condition, offered)`                   | `{ condition, dropped }` — the condition minus tags no longer offered.           |
| `retainOfferedTags(condition, offered, logger, viewName)` | `pruneTagCondition` that logs the dropped tags and returns the pruned condition. |

`keysOf` defaults to `tagKeys`. A view that treats something besides Azure DevOps tags as a tag
(Project Tracking's title-prefix tags) passes its own, returning keys that cannot collide with a
real tag's.

## `tagConditionTree.ts`

`idsKeptByTagCondition(roots, condition, keysOf?)` — the hierarchy ids a condition keeps, or `null`
when it narrows nothing. Exclusions hide every item that wears an excluded tag, with the subtree
beneath it, and keep its untagged ancestors; requirements keep each surviving match with its
ancestors and its surviving subtree.

## `TagConditionFilter.ts`

`renderTagConditionFilter(doc, { tags, specialTags?, condition, onChange })` builds the header's
**Tags** dropdown: quick search, include/exclude, any/all combining, and a trigger that clears an
active condition in one press. `specialTags` (`{ value, label }`) are view-derived tags listed first
and rendered emphasized (bold, accent color); their lower-cased `value` is their condition key.
`onChange` fires on every tick with the new `TagCondition`; repaint only the list so the open
dropdown survives. `tagConditionOf(selection)` converts a raw checkbox selection.

## `tagConditionUrl.ts`

`readUrlTagCondition(search)` and `searchWithTagCondition(search, condition)` keep the condition in
the page URL (`tags`, `notTags`, `tagMatch=all`) so the address bar is a shareable link to what is on
screen. `writeTagConditionUrl(doc, condition)` rewrites the current page URL in place.
