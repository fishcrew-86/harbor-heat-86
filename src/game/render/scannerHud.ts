import type { Patrol, ScannerLine } from '../sim/policeScanner';

/** Police on the map (#954): a blue badge pointing where the car or officer heads, with a red ring while its siren is on */
export function drawPatrols(ctx: CanvasRenderingContext2D, patrols: readonly Patrol[], mapX: (x: number) => number, mapZ: (z: number) => number,
  width: number, height: number, size: number): void {
  for (const p of patrols) {
    const x = mapX(p.x), y = mapZ(p.z), r = (p.car ? 8 : 5.5) * size;
    if (x < -r || y < -r || x > width + r || y > height + r) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-p.yaw); // yaw 0 faces +z, down the map
    ctx.beginPath();
    ctx.moveTo(-r * 0.75, r * 0.55);
    ctx.lineTo(0, r * 1.75);
    ctx.lineTo(r * 0.75, r * 0.55);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#2f6bff';
    ctx.fill();
    ctx.lineWidth = 2.2 * size;
    ctx.strokeStyle = p.siren ? '#ff3b3b' : '#ffffff';
    ctx.stroke();
    ctx.restore();
  }
}

/** The scanner over the corner map (#954): a lit strip that reads out what comes in */
export class ScannerHud {
  private readonly el = document.createElement('div');
  private shown = '';

  constructor(corner: HTMLElement, map: HTMLElement) {
    this.el.className = 'sr-scanner';
    this.el.hidden = true;
    corner.insertBefore(this.el, map);
  }

  update(on: boolean, line: ScannerLine | null): void {
    const key = on ? `${line?.n ?? 0}|${line?.text ?? ''}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.el.hidden = !on;
    this.el.classList.toggle('sr-scanner-live', Boolean(line));
    this.el.classList.toggle('sr-scanner-urgent', Boolean(line?.urgent));
    const text = document.createElement('span');
    text.textContent = line?.text ?? 'Scanner on';
    this.el.replaceChildren(document.createElement('i'), text);
  }
}
