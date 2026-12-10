import { MENTION_TOKEN_PATTERN } from "../../../ado/mentionIdentities";

import { escapeHtml } from "./markdownInline";
import { markdownToHtml } from "./markdownToHtml";
import { MENTION_CLASS, sanitizeRichText } from "./sanitizeRichText";

/**
 * What to render. `html` is Azure DevOps' own rendering of `text` and is preferred whenever it
 * exists, because that is where ADO resolves an `@`-mention to the person's name — the stored source
 * only carries their identity GUID.
 */
export interface MarkdownTextOptions {
  /** The Markdown (or ADO rich-text HTML) source. */
  text: string;
  /** ADO's rendering of `text`, when the response carried one; null falls back to rendering `text`. */
  html?: string | null;
  /**
   * Display names for the `@<guid>` mention tokens in `text`, keyed by lowercase GUID. Only consulted
   * when rendering the source; an unlisted GUID renders as a neutral "@mention" rather than exposing
   * a raw identity id to the reader.
   */
  mentionNames?: ReadonlyMap<string, string>;
}

/**
 * How Azure DevOps stores an `@`-mention inside Markdown. The shape is owned by `common/ado` (it is
 * an ADO storage detail, and the bulk resolver has to find the same tokens this renders); the regex
 * is built here rather than shared because a global one carries a mutable `lastIndex`.
 */
const MENTION_TOKEN = new RegExp(MENTION_TOKEN_PATTERN, "g");

/** The label shown for a mention whose GUID no directory answer resolved. */
const UNRESOLVED_MENTION = "mention";

export const MENTION_COLOR = "var(--mention-themed-foreground)";
export const MENTION_COLOR_FALLBACK = "var(--mention-foreground)";

/**
 * Renders Markdown / ADO rich text as safe, theme-aware DOM.
 *
 * The shared control for every place this extension shows author-written content — a work item's
 * description and every discussion note — so the rules for what may render (and what an `@`-mention
 * or an embedded screenshot looks like) live in exactly one place.
 *
 * The markup is NEVER assigned to `innerHTML` on the live page: it is parsed inert and rebuilt
 * against an allowlist by `sanitizeRichText`, because this content is written by whoever edited the
 * work item and is rendered inside the reader's signed-in ADO session.
 */
export function renderMarkdownText(doc: Document, options: MarkdownTextOptions): HTMLElement {
  const root = doc.createElement("div");
  root.className = "awesomeado-markdown";
  // Inherit the surrounding type so a note reads at the size of the row it belongs to; break long
  // unspaced tokens (a pasted URL) so they wrap instead of forcing the board to scroll sideways.
  root.style.cssText = ["font:inherit", "color:inherit", "overflow-wrap:anywhere"].join(";");

  const html =
    options.html !== undefined && options.html !== null && options.html.length > 0
      ? options.html
      : markdownToHtml(expandMentions(options.text, options.mentionNames));

  root.append(sanitizeRichText(doc, html));
  styleRenderedContent(root);
  return root;
}

/**
 * Replace each `@<guid>` token with a mention span carrying the person's name.
 *
 * The span is built here rather than left to the Markdown converter so the display name is escaped
 * exactly once, at the moment it becomes markup.
 */
function expandMentions(text: string, names: ReadonlyMap<string, string> | undefined): string {
  return text.replace(MENTION_TOKEN, (_match, guid: string) => {
    const name = names?.get(guid.toLowerCase()) ?? UNRESOLVED_MENTION;
    return `<span class="${MENTION_CLASS}">@${escapeHtml(name)}</span>`;
  });
}

/**
 * Apply the control's own look to the sanitized DOM.
 *
 * Done after the rebuild, and inline, for the same reason every other control here styles inline:
 * this renders inside ADO's page, where a class-based rule of ours is one stylesheet update away
 * from being overridden — and the sanitizer deliberately drops any `style` the source tried to set.
 */
function styleRenderedContent(root: HTMLElement): void {
  for (const mention of root.querySelectorAll<HTMLElement>(`.${MENTION_CLASS}`)) {
    // Purple and bold, and never underlined: a mention is a person the text is talking about, so it
    // must stand out from the prose without borrowing any of the signals that mean "click me".
    mention.style.cssText = [
      `color:${MENTION_COLOR_FALLBACK}`,
      `color:${MENTION_COLOR}`,
      "font-weight:700",
      "text-decoration:none",
    ].join(";");
  }
  for (const link of root.querySelectorAll<HTMLElement>("a")) {
    link.style.color = "var(--communication-foreground)";
  }
  for (const code of root.querySelectorAll<HTMLElement>("code")) {
    code.style.cssText = [
      "font-family:monospace",
      "background:var(--control-background-muted)",
      "border-radius:3px",
      "padding:0 3px",
    ].join(";");
  }
  for (const quote of root.querySelectorAll<HTMLElement>("blockquote")) {
    quote.style.cssText = [
      "margin:4px 0",
      "padding-left:8px",
      "border-left:2px solid var(--control-border-strong)",
    ].join(";");
  }
  // ADO descriptions arrive as a stack of paragraphs; the browser default margin between them turns
  // a three-line description into a screenful.
  for (const paragraph of root.querySelectorAll<HTMLElement>("p")) {
    paragraph.style.margin = "0 0 4px 0";
  }
  styleLists(root);
  styleTables(root);
}

/** Bullet shapes by nesting depth, so each level of a multi-level list is told apart at a glance. */
const BULLETS_BY_DEPTH = ["disc", "circle", "square"] as const;

/**
 * Restores list bullets, numbers and indentation.
 *
 * Azure DevOps' page stylesheet resets lists (no markers, no padding), so without these a list
 * rendered as plain unindented lines and every level of a nested list collapsed into one.
 */
function styleLists(root: HTMLElement): void {
  for (const list of root.querySelectorAll<HTMLElement>("ul, ol")) {
    const depth = listDepth(root, list);
    const marker =
      list.tagName === "OL" ? "decimal" : BULLETS_BY_DEPTH[depth % BULLETS_BY_DEPTH.length];
    list.style.cssText = [
      // A nested list sits tight under its item; only the outermost one is spaced from what follows.
      depth === 0 ? "margin:0 0 4px 0" : "margin:0",
      "padding-left:20px",
      `list-style:${marker ?? "disc"} outside`,
    ].join(";");
  }
  for (const item of root.querySelectorAll<HTMLElement>("li")) {
    // ADO's page sets `li { list-style: none }`, which beats the marker the item would otherwise
    // inherit from its list; inheriting explicitly puts the bullet or number back.
    item.style.cssText = "display:list-item;list-style:inherit";
  }
}

/** How many lists enclose `list` inside `root`. */
function listDepth(root: HTMLElement, list: HTMLElement): number {
  let depth = 0;
  for (let parent = list.parentElement; parent !== null && parent !== root;) {
    if (parent.tagName === "UL" || parent.tagName === "OL") {
      depth += 1;
    }
    parent = parent.parentElement;
  }
  return depth;
}

/**
 * Gives tables visible cell borders and keeps a wide one scrolling inside its own box, so a table
 * with a long notes column never widens the board.
 */
function styleTables(root: HTMLElement): void {
  for (const table of root.querySelectorAll<HTMLElement>("table")) {
    table.style.cssText = [
      "border-collapse:collapse",
      "display:block",
      "max-width:100%",
      "overflow-x:auto",
      "margin:0 0 4px 0",
    ].join(";");
  }
  for (const cell of root.querySelectorAll<HTMLElement>("th, td")) {
    cell.style.cssText = [
      "border:1px solid var(--control-border-strong)",
      "padding:2px 6px",
      "vertical-align:top",
      `text-align:${cell.getAttribute("align") ?? "left"}`,
      cell.tagName === "TH" ? "font-weight:700" : "",
      isHeaderCell(cell) ? "background:var(--control-background-subtle)" : "",
    ]
      .filter((rule) => rule.length > 0)
      .join(";");
  }
}

// Rich-text tables pasted into ADO often mark their header with plain `td` cells, so the first row is
// tinted too, not just `th` cells.
function isHeaderCell(cell: HTMLElement): boolean {
  const row = cell.parentElement;
  return cell.tagName === "TH" || (row instanceof HTMLTableRowElement && row.rowIndex === 0);
}
