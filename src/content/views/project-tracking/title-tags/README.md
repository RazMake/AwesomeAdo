# title-tags

Project Tracking's **Tags** filter and its title tags.

A row title that starts with `(text)` or `[text]` names a _title tag_: the row shows its title
without that prefix and wears `text` as a bright pill at the end of its inline pills. Title tags
take part in the header Tags filter exactly like Azure DevOps tags, but they are listed first and
emphasized (bold, accent-colored) so the reader can tell them apart.

## API

### `titleTag.ts`

| Export                  | Purpose                                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `parseTitleTag(title)`  | `{ displayTitle, tag }`. The tag is the trimmed prefix text, or `null`. A title that is only the prefix keeps it as its display title.    |
| `titleTagValue(tag)`    | The filter value for a title tag, `[tag]` — bracketed so it never collides with an Azure DevOps tag; `(tag)` and `[tag]` titles share it. |
| `itemTagKeys(item)`     | The lower-cased keys an item answers a tag condition with: its Azure DevOps tags plus its title tag value.                                |
| `titleTagsInUse(items)` | The distinct title tags worn by `items` as `SpecialTagOption`s (first spelling wins), sorted case-insensitively.                          |

Only matching brackets form a prefix, and only the first one counts: `(a) (b) Title` is tagged `a`
and reads `(b) Title`. An empty prefix such as `()` is ordinary title text.

### `TitleTagPill.ts`

`renderTitleTagPill(doc, tag)` builds the row's pill (`awesomeado-tracking__title-tag`) from the
shared tag pill, colored by the tag's hue ignoring case.

### `ItemTagFilter.ts`

| Export                                       | Purpose                                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `renderItemTagFilter(params)`                | The header Tags filter. Returns `{ element, refresh() }`; `refresh` rebuilds it in place from the live tree. |
| `narrowToItemTags(visible, root, condition)` | `visible` narrowed by the condition, judged over the root's children; the root always stays.                 |
| `idsKeptByItemTags(root, condition)`         | The ids the condition keeps among the rows, or `null` when it narrows nothing.                               |

`params` are `{ doc, root, state, logger, onChange }`. `state.itemTags` holds the condition; the
filter writes every change there and to the page URL (`tags`, `notTags`, `tagMatch`), drops any
selected tag no row carries any more, logs each change with how many rows it keeps, and calls
`onChange` so the board re-narrows its tree. Seed `state.itemTags` with `readUrlTagCondition` so a
shared link opens on the same filter.

The behavior is the All Projects Catalog's (see [`tag-selection`](../../tag-selection/README.md)):
include and exclude per tag, any/all matching, and excluding a tag hides the rows that wear it
(with the rows beneath them) while their untagged parents stay.
