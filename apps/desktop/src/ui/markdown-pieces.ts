// A definition anywhere can turn text above it into a link, and an HTML block can run past blank
// lines, so text with either is read whole.
const READ_WHOLE = /\[[^\]\n]*\]:|^ {0,3}</m;
// A line after a blank one that may still belong to the block above: indented, a list item, a
// quote or a table row.
const MAY_CONTINUE = /^(\s|[-*+](\s|$)|\d{1,9}[.)](\s|$)|>|\|)/;
const BLANK = /^[ \t\r]*$/;
const FENCE_OPEN = /^(`{3,})[^`]*$|^(~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})\s*$/;

// Splits markdown into pieces that read the same apart as together: only at a blank line outside
// a code fence, before a line that starts a block of its own. Drawn one after another, with a line
// break between them, the pieces give what the whole text gives.
export function markdownPieces(text: string): string[] {
  if (READ_WHOLE.test(text)) return [text];
  const lines = text.split("\n");
  const pieces: string[] = [];
  let start = 0;
  let fence: string | undefined;
  let afterBlank = false;
  let content = false;
  for (const [index, line] of lines.entries()) {
    if (fence !== undefined) {
      const close = FENCE_CLOSE.exec(line)?.[1];
      if (close !== undefined && close[0] === fence[0] && close.length >= fence.length) {
        fence = undefined;
      }
      continue;
    }
    if (BLANK.test(line)) {
      afterBlank = true;
      continue;
    }
    if (afterBlank && content && !MAY_CONTINUE.test(line)) {
      pieces.push(lines.slice(start, index).join("\n"));
      start = index;
    }
    afterBlank = false;
    content = true;
    const open = FENCE_OPEN.exec(line);
    if (open !== null) fence = open[1] ?? open[2];
  }
  pieces.push(lines.slice(start).join("\n"));
  return pieces;
}
