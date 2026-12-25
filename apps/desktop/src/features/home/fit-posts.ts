import { type RefObject, useLayoutEffect } from "react";

const LEAST_BESIDE = 2;
// With the cards in one column there is no height to match.
const IN_ONE_COLUMN = 4;

// Shows whole posts until this half reaches the other's end; the other grows by what is left over.
function fit(list: HTMLElement, side: HTMLElement, other: HTMLElement): void {
  const posts = [...list.children].filter((post) => post instanceof HTMLElement);
  // Without a height of its own, the list takes only what the other half leaves it.
  list.style.minHeight = "";
  for (const post of posts) post.hidden = false;
  const room = list.clientHeight;
  const least = side.offsetLeft === other.offsetLeft ? IN_ONE_COLUMN : LEAST_BESIDE;
  const heights = posts.map((post) => post.getBoundingClientRect().height);
  let height = 0;
  let count = 0;
  for (const next of heights) {
    // Half a pixel is rounding, not room for one more post.
    if (count >= least && height >= room - 0.5) break;
    height += next;
    count += 1;
  }
  posts.forEach((post, index) => {
    post.hidden = index >= count;
  });
  list.style.minHeight = `${height}px`;
}

export function useFitPosts(ref: RefObject<HTMLElement | null>, posts: readonly unknown[]): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: other posts fit differently
  useLayoutEffect(() => {
    const list = ref.current;
    const side = list?.closest("section")?.parentElement;
    const other = side?.previousElementSibling;
    if (!list || !side || !(other instanceof HTMLElement)) return;
    const again = () => fit(list, side, other);
    again();
    const resized = new ResizeObserver(again);
    resized.observe(list);
    // The other half is stretched to this one's end, so its size never says it needs less.
    const changed = new MutationObserver(again);
    changed.observe(other, { childList: true, characterData: true, subtree: true });
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [posts]);
}
