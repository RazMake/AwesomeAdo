import { renderInline } from "./markdownInline";

/**
 * Bullet and numbered lists, including nested levels.
 *
 * Nesting is decided by indentation, the way ADO's own Markdown renderer reads it: an item indented
 * deeper than the item above it opens a sub-list inside that item, and a shallower one closes back
 * out to the matching level. Treating every item as top-level flattened a multi-level list into one
 * run of bullets and lost its structure.
 */

/** Matches a list item and captures its indentation, its marker and its text. */
const LIST_ITEM = /^([ \t]*)([-*+]|\d+[.)])\s+(.*)$/;

/** A tab indents as far as four spaces, the width ADO's editor inserts for one nesting level. */
const TAB_WIDTH = 4;

type ListTag = "ul" | "ol";

interface ListLine {
  indent: number;
  tag: ListTag;
  text: string;
}

/** An item's content in reading order: rendered text runs and the sub-lists between them. */
interface ListItem {
  parts: Array<string | List>;
}

interface List {
  tag: ListTag;
  indent: number;
  items: ListItem[];
}

/** The parsed list item on `line`, or null when the line is not a list item. */
function parseListLine(line: string): ListLine | null {
  const match = LIST_ITEM.exec(line);
  if (match === null) {
    return null;
  }
  const marker = match[2] ?? "-";
  return {
    indent: indentWidth(match[1] ?? ""),
    tag: /^\d/.test(marker) ? "ol" : "ul",
    text: match[3] ?? "",
  };
}

/** True when `line` starts a list. */
export function isListItem(line: string): boolean {
  return parseListLine(line) !== null;
}

function indentWidth(whitespace: string): number {
  let width = 0;
  for (const character of whitespace) {
    width += character === "\t" ? TAB_WIDTH : 1;
  }
  return width;
}

function leadingIndent(line: string): number {
  return indentWidth(/^[ \t]*/.exec(line)?.[0] ?? "");
}

/**
 * An indented, non-blank line under an item is more of that item's text (a wrapped line, or a
 * paragraph the author indented to keep inside the item). A fence is left to end the list, because
 * a code block is never rendered as item text.
 */
function isContinuation(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && leadingIndent(line) > 0 && !trimmed.startsWith("```");
}

/** True when `line` keeps an open list going. */
function continuesList(line: string): boolean {
  return isListItem(line) || isContinuation(line);
}

/** The index of the next non-blank line at or after `start`, or -1 when only blank lines remain. */
function nextNonBlank(lines: readonly string[], start: number): number {
  for (let index = start; index < lines.length; index += 1) {
    if ((lines[index] ?? "").trim().length > 0) {
      return index;
    }
  }
  return -1;
}

/**
 * Parses the list starting at `start`, appends its HTML to `blocks`, and returns the index of the
 * last line it consumed.
 *
 * A blank line does not end the list when another item (or indented item text) follows it: authors
 * space their items out, and splitting there would restart the numbering or the bullets.
 */
export function appendList(lines: readonly string[], start: number, blocks: string[]): number {
  const builder = new ListBuilder();
  let last = start;
  let index = start;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim().length === 0) {
      const next = nextNonBlank(lines, index);
      if (next === -1 || !continuesList(lines[next] ?? "")) {
        break;
      }
      index = next;
      continue;
    }
    if (!continuesList(line)) {
      break;
    }
    builder.addLine(line);
    last = index;
    index += 1;
  }
  blocks.push(...builder.render());
  return last;
}

/** Assembles list lines into nested lists by their indentation. */
class ListBuilder {
  private readonly roots: List[] = [];
  /** The lists from the outermost to the one the last item went into. */
  private readonly open: List[] = [];

  addLine(line: string): void {
    const item = parseListLine(line);
    if (item === null) {
      this.continueItem(line);
    } else {
      this.addItem(item);
    }
  }

  /** One HTML block per top-level list. */
  render(): string[] {
    return this.roots.map(renderList);
  }

  private addItem(line: ListLine): void {
    this.closeListsDeeperThan(line.indent);
    const current = this.currentList();
    const item: ListItem = { parts: [renderInline(line.text)] };
    if (current !== undefined && line.indent <= current.indent) {
      if (current.tag === line.tag) {
        current.items.push(item);
        return;
      }
      // Same level, other kind of marker: a sibling list rather than more of this one.
      this.open.pop();
    }
    this.openList({ tag: line.tag, indent: line.indent, items: [item] });
  }

  /**
   * Appends an indented text line to the item it belongs to: the last item of the deepest open list
   * whose marker is not indented further than the text, so text outdented past a sub-list's marker
   * continues the outer item after that sub-list.
   */
  private continueItem(line: string): void {
    this.closeListsDeeperThan(leadingIndent(line));
    const item = this.lastItem();
    if (item === undefined) {
      return;
    }
    const html = renderInline(line.trim());
    const lastPart = item.parts[item.parts.length - 1];
    if (typeof lastPart === "string") {
      item.parts[item.parts.length - 1] = `${lastPart}<br>${html}`;
    } else {
      item.parts.push(html);
    }
  }

  /** The outermost list always stays open; a shallower first line still belongs to it. */
  private closeListsDeeperThan(indent: number): void {
    while (this.open.length > 1 && indent < (this.currentList()?.indent ?? 0)) {
      this.open.pop();
    }
  }

  private currentList(): List | undefined {
    return this.open[this.open.length - 1];
  }

  private lastItem(): ListItem | undefined {
    const list = this.currentList();
    return list?.items[list.items.length - 1];
  }

  private openList(list: List): void {
    const parentItem = this.lastItem();
    if (parentItem === undefined) {
      this.roots.push(list);
    } else {
      parentItem.parts.push(list);
    }
    this.open.push(list);
  }
}

function renderList(list: List): string {
  const items = list.items.map((item) => `<li>${item.parts.map(renderPart).join("")}</li>`);
  return `<${list.tag}>${items.join("")}</${list.tag}>`;
}

function renderPart(part: string | List): string {
  return typeof part === "string" ? part : renderList(part);
}
