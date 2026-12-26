import { ARROW_HALF, clearOfPanels } from '../render/edgeArrow';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

export const edgeArrowScenarios: { name: string; run: () => void }[] = [{
  name: 'waypoint arrow: the wallet and the corner map never cover it at the screen edge',
  run: () => {
    // a 1280x720 window, as the HUD lays it out
    const wallet = box(1080, 14, 1266, 130);
    const map = box(1046, 406, 1264, 592);
    const covered = (y: number) => [wallet, map].some((p) => y + ARROW_HALF.y > p.top && y - ARROW_HALF.y < p.bottom);
    if (!covered(412)) throw new Error('the check should see an arrow at the map edge as covered');
    for (let y = 120; y <= 570; y += 5) {
      const at = clearOfPanels(1234, y, wallet, map);
      if (covered(at)) throw new Error(`right edge at ${y}: still covered at ${at}`);
      if (!covered(y) && at !== y) throw new Error(`right edge at ${y}: nothing is in the way, but it moved to ${at}`);
      if (clearOfPanels(46, y, wallet, map) !== y) throw new Error(`left edge at ${y}: should stay put`);
    }
    const tall = box(1080, 14, 1266, 360);
    const squeezed = clearOfPanels(1234, 412, tall, map);
    if (squeezed <= tall.bottom || squeezed >= map.top) throw new Error(`a tall wallet should leave the arrow between it and the map, got ${squeezed}`);
  },
}];
