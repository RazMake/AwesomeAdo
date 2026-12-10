import type { TrackedWorkItem } from "../../../common/ado/TrackedWorkItem";
import { tagKeys } from "../tag-selection/tagCondition";

/**
 * The tags EVERY project carries — the query's own condition rather than anything about a project.
 *
 * A query that selects its projects by a tag stamps that tag on every row it returns, so showing it
 * says nothing and offering it as a filter narrows nothing. Measured over the projects (the query's
 * top-level results) because that is what the condition selected; a descendant inherits nothing.
 *
 * Needs at least two projects: with one, there is no way to tell the query's condition apart from
 * that project's own tags, and guessing would hide the only tags there are.
 */
export function queryWideTags(roots: readonly TrackedWorkItem[]): ReadonlySet<string> {
  if (roots.length < 2) return new Set();
  const [first, ...rest] = roots;
  const shared = new Set(tagKeys(first!));
  for (const root of rest) {
    const keys = new Set(tagKeys(root));
    for (const key of shared) {
      if (!keys.has(key)) shared.delete(key);
    }
  }
  return shared;
}

/**
 * The query's own condition tags, spelled as the projects actually wear them.
 *
 * `queryWideTags` answers in lower case because it exists to COMPARE, but creating a project has to
 * WRITE the tag — and Azure DevOps stores the first spelling it is given, so writing the lower-cased
 * form would leave the catalog carrying two visibly different spellings of one tag.
 */
export function queryWideTagNames(roots: readonly TrackedWorkItem[]): string[] {
  const shared = queryWideTags(roots);
  const first = roots[0];
  if (shared.size === 0 || first === undefined) return [];
  return first.tags.map((tag) => tag.trim()).filter((tag) => shared.has(tag.toLowerCase()));
}
