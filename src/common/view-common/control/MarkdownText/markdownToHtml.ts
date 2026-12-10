/**
 * Converts the Markdown subset Azure DevOps notes and descriptions are written in into an HTML
 * string, ready for `sanitizeRichText` to turn into DOM.
 *
 * WHY a hand-written converter rather than a library: this runs inside a content script injected on
 * every ADO page, so every kilobyte is paid for on pages that never render a note — and the input is
 * not arbitrary Markdown but the narrow subset ADO's own editors produce. The output is NEVER
 * trusted: it is always handed to `sanitizeRichText`, which is what makes passing raw HTML through
 * safe (see below) rather than a scripting hole.
 *
 * Raw HTML lines pass through deliberately. An ADO rich-text field (`System.Description` and any
 * note posted before the project moved to Markdown) arrives as HTML, and escaping it would show a
 * reader their description's markup instead of their description.
 */

import { escapeSource, renderInline } from "./markdownInline";
import { appendList, isListItem } from "./markdownList";
import { appendTable } from "./markdownTable";

/** A line that opens or closes a fenced code block. */
const FENCE = /^```/;

/** Matches a Markdown heading and captures its level and text. */
const HEADING = /^(#{1,6})\s+(.*)$/;

/** Matches a horizontal rule (three or more dashes, underscores or asterisks). */
const HORIZONTAL_RULE = /^(?:---+|___+|\*\*\*+)$/;

/** Matches a line that is already HTML, which is passed through untouched (see the file comment). */
const RAW_HTML_LINE = /^<\/?[a-zA-Z]/;

/** Convert a Markdown (or already-HTML) source string into an HTML string. */
export function markdownToHtml(source: string): string {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  const paragraph: string[] = [];

  const flushParagraph = (): void => {
    if (paragraph.length > 0) {
      // Single newlines inside a paragraph are line breaks, not word joins: a note's author pressed
      // Enter to start a new line and expects to see one.
      blocks.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
      paragraph.length = 0;
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (FENCE.test(line.trim())) {
      flushParagraph();
      index = appendCodeBlock(lines, index, blocks);
      continue;
    }
    const block: string[] = [];
    const blockEnd = appendBlock(lines, index, block);
    if (blockEnd !== null) {
      flushParagraph();
      blocks.push(...block);
      index = blockEnd;
      continue;
    }
    appendLine(line, blocks, paragraph, flushParagraph);
  }

  flushParagraph();
  return blocks.join("\n");
}

/**
 * Appends the table or list starting at `index` and returns the index of its last line, or returns
 * null when no such block starts there. Only a confirmed table is taken (its delimiter row must
 * follow), so an ordinary line that merely contains a pipe falls through untouched.
 */
function appendBlock(lines: readonly string[], index: number, blocks: string[]): number | null {
  const tableEnd = appendTable(lines, index, blocks);
  if (tableEnd !== null) {
    return tableEnd;
  }
  return isListItem(lines[index] ?? "") ? appendList(lines, index, blocks) : null;
}

/**
 * Appends one line that is not part of a fence, a table or a list.
 *
 * Kept separate from the main loop so the loop reads as the kinds of line it can meet rather than as
 * one long branch chain.
 */
function appendLine(
  line: string,
  blocks: string[],
  paragraph: string[],
  flushParagraph: () => void,
): void {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    flushParagraph();
    return;
  }
  const heading = HEADING.exec(trimmed);
  if (heading) {
    flushParagraph();
    const level = heading[1]?.length ?? 1;
    blocks.push(`<h${level}>${renderInline(heading[2] ?? "")}</h${level}>`);
    return;
  }
  if (HORIZONTAL_RULE.test(trimmed)) {
    flushParagraph();
    blocks.push("<hr>");
    return;
  }
  if (trimmed.startsWith("> ")) {
    flushParagraph();
    blocks.push(`<blockquote>${renderInline(trimmed.slice(2))}</blockquote>`);
    return;
  }
  if (RAW_HTML_LINE.test(trimmed)) {
    // Already HTML (an ADO rich-text field): pass it straight to the sanitizer, which is what
    // decides whether any of it may render.
    flushParagraph();
    blocks.push(line);
    return;
  }
  paragraph.push(trimmed);
}

/**
 * Appends a fenced code block and returns the index of its closing fence (or of the last line when
 * the fence was never closed, so an unterminated block ends the document instead of looping).
 */
function appendCodeBlock(lines: string[], start: number, blocks: string[]): number {
  const body: string[] = [];
  let index = start + 1;
  while (index < lines.length && !FENCE.test((lines[index] ?? "").trim())) {
    body.push(lines[index] ?? "");
    index += 1;
  }
  // Escaped, unlike every other line: code is quoted verbatim by definition, so markup inside it is
  // content to show, never markup to render.
  blocks.push(`<pre><code>${escapeSource(body.join("\n"))}</code></pre>`);
  return index;
}
