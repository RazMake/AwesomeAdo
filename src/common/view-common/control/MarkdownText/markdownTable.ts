import { renderInline } from "./markdownInline";

/**
 * GitHub-flavored Markdown tables, the form ADO's Markdown editor writes: a header row, a delimiter
 * row of dashes (optionally `:`-aligned), then body rows until a blank or pipe-less line.
 */

/** One delimiter cell: dashes, optionally flanked by the `:` alignment markers. */
const DELIMITER_CELL = /^:?-+:?$/;

/** An unescaped cell separator. */
const CELL_SEPARATOR = /(?<!\\)\|/;

type Alignment = "left" | "center" | "right" | null;

/**
 * Appends the table starting at `start` and returns the index of its last row, or returns null
 * (appending nothing) when the lines at `start` are not a table.
 */
export function appendTable(
  lines: readonly string[],
  start: number,
  blocks: string[],
): number | null {
  const header = lines[start] ?? "";
  const alignments = parseDelimiterRow(lines[start + 1] ?? "");
  if (!header.includes("|") || alignments === null) {
    return null;
  }
  const headerCells = splitRow(header);
  if (headerCells.length !== alignments.length) {
    return null;
  }
  const body: string[][] = [];
  let index = start + 2;
  while (index < lines.length && isBodyRow(lines[index] ?? "")) {
    body.push(splitRow(lines[index] ?? ""));
    index += 1;
  }
  blocks.push(renderTable(headerCells, body, alignments));
  return index - 1;
}

function isBodyRow(line: string): boolean {
  return line.trim().length > 0 && line.includes("|");
}

/** The column alignments a delimiter row declares, or null when `line` is not a delimiter row. */
function parseDelimiterRow(line: string): Alignment[] | null {
  if (!line.includes("|")) {
    return null;
  }
  const cells = splitRow(line);
  if (cells.length === 0 || !cells.every((cell) => DELIMITER_CELL.test(cell))) {
    return null;
  }
  return cells.map(alignmentOf);
}

function alignmentOf(cell: string): Alignment {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  return left ? "left" : null;
}

/** The trimmed cells of one row; the optional outer pipes do not delimit empty cells. */
function splitRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) {
    row = row.slice(1);
  }
  if (row.endsWith("|") && !row.endsWith("\\|")) {
    row = row.slice(0, -1);
  }
  return row.split(CELL_SEPARATOR).map((cell) => cell.replace(/\\\|/g, "|").trim());
}

function renderTable(header: string[], body: string[][], alignments: Alignment[]): string {
  const head = `<thead>${renderRow("th", header, alignments)}</thead>`;
  const rows = body.map((cells) => renderRow("td", cells, alignments)).join("");
  return `<table>${head}${rows.length > 0 ? `<tbody>${rows}</tbody>` : ""}</table>`;
}

/**
 * One row, padded or truncated to the header's column count so a short or over-long row never
 * shifts the cells after it into the wrong column.
 */
function renderRow(tag: "th" | "td", cells: string[], alignments: Alignment[]): string {
  const rendered = alignments.map((alignment, column) => {
    const align = alignment === null ? "" : ` align="${alignment}"`;
    return `<${tag}${align}>${renderInline(cells[column] ?? "")}</${tag}>`;
  });
  return `<tr>${rendered.join("")}</tr>`;
}
