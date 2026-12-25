import type { MouseEvent } from "react";

// For `onMouseEnter` on a row that is one line: hovering shows all of any text that did not fit.
export function showWhole({ currentTarget: row }: MouseEvent<HTMLElement>): void {
  const cut = [...row.children].filter((part) => part.scrollWidth > part.clientWidth);
  row.title = cut.map((part) => part.textContent).join(" ");
}
