/**
 * The inline Markdown rules (code spans, images, links and emphasis) shared by every block kind the
 * converter emits — paragraphs, headings, list items and table cells.
 */

/** The private markers protecting a span from later rewrites. `\u0000` cannot occur in real text. */
const MARKER_START = "\u0000";
const MARKER_END = "\u0000";

/**
 * Applies the inline rules to one line.
 *
 * Code spans, images and links are lifted out behind private markers FIRST so the emphasis rules can
 * never rewrite the characters inside a URL (an underscore in a path is not italics) or inside code.
 */
export function renderInline(text: string): string {
  const protectedSpans: string[] = [];
  const protect = (html: string): string =>
    `${MARKER_START}P${protectedSpans.push(html) - 1}${MARKER_END}`;

  let result = text.replace(/`([^`]+)`/g, (_match, code: string) =>
    protect(`<code>${escapeSource(code)}</code>`),
  );
  result = result.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_match, alt: string, url: string) =>
    protect(`<img src="${escapeAttribute(url)}" alt="${escapeAttribute(alt)}">`),
  );
  result = result.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) =>
    protect(`<a href="${escapeAttribute(url)}">${applyEmphasis(label)}</a>`),
  );
  result = applyEmphasis(result);
  return result.replace(
    new RegExp(`${MARKER_START}P(\\d+)${MARKER_END}`, "g"),
    (_match, index: string) => protectedSpans[Number(index)] ?? "",
  );
}

/** Bold, italic, strikethrough and underline, in the forms ADO's editors emit. */
function applyEmphasis(text: string): string {
  return text
    .replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+?)__/g, "<strong>$1</strong>")
    .replace(/~~([^~]+?)~~/g, "<del>$1</del>")
    .replace(/\*([^*\s][^*]*?)\*/g, "<em>$1</em>")
    .replace(/(^|[^\w])_([^_\s][^_]*?)_(?=[^\w]|$)/g, "$1<em>$2</em>");
}

/** An `&` that does not already start a character reference. */
const BARE_AMPERSAND = /&(?!(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);)/gi;

/** Escape text destined for an HTML text node. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Escape Markdown source text, leaving the character references already in it intact.
 *
 * ADO stores a Markdown field HTML-escaped (`a && b` arrives as `a &amp;&amp; b`, and a link's
 * query string as `?x=1&amp;y=2`). Escaping that a second time showed readers `&amp;` in code and
 * broke every link with more than one query parameter.
 */
export function escapeSource(value: string): string {
  return value.replace(BARE_AMPERSAND, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Escape a value destined for a double-quoted HTML attribute. */
function escapeAttribute(value: string): string {
  return escapeSource(value).replace(/"/g, "&quot;");
}
