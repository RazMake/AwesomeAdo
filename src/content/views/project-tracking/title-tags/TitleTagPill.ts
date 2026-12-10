import {
  renderTagPill,
  tagPillBackground,
} from "../../../../common/view-common/control/TagPill/TagPill";

/**
 * The bright pill a row's title tag reads as, at the end of the row's inline pills.
 *
 * The shared tag pill, so it reads as a tag; heavier and hue-keyed case-insensitively, because the
 * filter treats `(Beta)` and `[beta]` as one tag and every row wearing it should share one color.
 */
export function renderTitleTagPill(doc: Document, tag: string): HTMLElement {
  const pill = renderTagPill(doc, { tag });
  pill.classList.add("awesomeado-tracking__title-tag");
  pill.title = `Title tag: ${tag}`;
  pill.style.background = tagPillBackground(tag.toLowerCase());
  pill.style.fontWeight = "700";
  pill.style.marginLeft = "6px";
  return pill;
}
