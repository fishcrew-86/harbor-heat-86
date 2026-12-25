type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Half the size of the screen-edge arrow with its distance under it, plus a little air */
export const ARROW_HALF = { x: 34, y: 36 };

/** Slides the screen-edge arrow up or down its edge until the wallet and the corner map no longer cover it. */
export function clearOfPanels(x: number, y: number, wallet: Box, map: Box): number {
  const over = (p: Box) => x + ARROW_HALF.x > p.left && x - ARROW_HALF.x < p.right && y + ARROW_HALF.y > p.top && y - ARROW_HALF.y < p.bottom;
  if (over(map)) y = map.top - ARROW_HALF.y;
  if (over(wallet)) y = wallet.bottom + ARROW_HALF.y;
  // no room for it between the two: sit in the middle of the gap
  return over(map) ? (wallet.bottom + map.top) / 2 : y;
}
