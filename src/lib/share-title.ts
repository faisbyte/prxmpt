/** Room for the title beside the streak in the share image, in pixels. */
export const TITLE_WIDTH = 720;

/** Average width of a character as a share of the type size. */
const CHAR = 0.53;

/**
 * The type size for a share image's title: one line when it can be large,
 * otherwise two smaller ones. Words never wrap, so the longest must fit too.
 */
export function titleSize(title: string) {
  const fit = (chars: number) => TITLE_WIDTH / (chars * CHAR);
  const oneLine = fit(title.length);
  if (oneLine >= 76) return Math.floor(Math.min(112, oneLine));
  const longestWord = Math.max(...title.split(/\s+/).map((w) => w.length));
  // A little short of two full lines, since a line breaks before it is full.
  return Math.floor(Math.min(76, oneLine * 1.7, fit(longestWord)));
}
