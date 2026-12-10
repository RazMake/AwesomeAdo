/** The pair each wrapping character puts around a selection: quotes and emphasis repeat, brackets close. */
const WRAPPING_PAIRS: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["`", ["`", "`"]],
  ["'", ["'", "'"]],
  ['"', ['"', '"']],
  ["*", ["*", "*"]],
  ["_", ["_", "_"]],
  ["(", ["(", ")"]],
  ["[", ["[", "]"]],
]);

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Put `open` and `close` around the current selection, leaving the same words selected. */
export function wrapSelection(input: TextField, open: string, close: string): void {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const selected = input.value.slice(start, end);
  input.setRangeText(`${open}${selected}${close}`, start, end);
  input.setSelectionRange(start + open.length, start + open.length + selected.length);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Wrap the selection when `event` types one of the wrapping characters over it.
 *
 * Only a non-empty selection is wrapped: with nothing selected the character is ordinary typing. A
 * Ctrl/Cmd chord is a shortcut rather than typing, but Ctrl+Alt is AltGr, which is how several
 * keyboard layouts type `[` and `` ` `` in the first place.
 */
export function wrapSelectionOnTypedCharacter(event: KeyboardEvent, input: TextField): boolean {
  const pair = WRAPPING_PAIRS.get(event.key);
  if (
    pair === undefined ||
    event.isComposing ||
    event.metaKey ||
    (event.ctrlKey && !event.altKey)
  ) {
    return false;
  }
  const start = input.selectionStart;
  const end = input.selectionEnd;
  if (start === null || end === null || start === end) {
    return false;
  }
  event.preventDefault();
  wrapSelection(input, pair[0], pair[1]);
  return true;
}

/** Give a plain text box (one not built on the Markdown field) the same selection wrapping. */
export function enableSelectionWrapping(input: TextField): void {
  (input as HTMLElement).addEventListener("keydown", (event) => {
    wrapSelectionOnTypedCharacter(event, input);
  });
}
