import { RADIO_STATIONS } from '../data/radioStations';
import { nowPlaying, type RadioNow } from '../sim/carRadio';

const SHOW_MS = 4500;

/** "88.6 Neon Tide" and the song on air */
export function radioLabel(now: RadioNow, noSignal = false): { station: string; track: string } {
  if (now.setting === 'off') return { station: 'Radio off', track: '' };
  const { name, freq, tracks } = RADIO_STATIONS[now.setting];
  return { station: `${freq} ${name}`, track: noSignal ? 'No signal' : nowPlaying(tracks, now.sec)?.track.title ?? 'No signal' };
}

/** A line under the compass that shows the station and song for a moment when either changes (#404), and the keys that tune it (#657). */
export class RadioDisplay {
  private readonly el = document.createElement('div');
  private shown = '';
  private hideAt = 0;

  constructor(container: HTMLElement) {
    this.el.className = 'sr-radio';
    this.el.style.cssText = 'position:absolute;left:50%;top:64px;transform:translateX(-50%);padding:5px 12px;background:rgba(12,14,20,0.68);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f3f5fa;border:1px solid rgba(255,255,255,0.12);border-radius:4px;font:600 12px/1.2 var(--hh-ui,system-ui,sans-serif);letter-spacing:0.02em;white-space:nowrap;pointer-events:none;z-index:4;opacity:0;transition:opacity 0.25s;box-shadow:0 2px 10px rgba(0,0,0,0.3)';
    this.el.innerHTML = '<span style="color:#66efd0;font-weight:700"></span><span style="margin-left:8px;color:rgba(243,245,250,0.86)"></span><span style="margin-left:12px;opacity:0.85"><kbd style="font-size:15px;line-height:0.8">,</kbd><kbd style="font-size:15px;line-height:0.8">.</kbd> tune</span>';
    container.appendChild(this.el);
  }

  update(now: RadioNow | null, noSignal: boolean, visible: boolean): void {
    const label = now && radioLabel(now, noSignal);
    const key = label ? `${label.station}|${label.track}` : '';
    const t = performance.now();
    if (key !== this.shown) {
      this.shown = key;
      this.hideAt = key ? t + SHOW_MS : 0;
      if (label) {
        const [station, track] = this.el.children as unknown as HTMLElement[];
        station.textContent = label.station;
        track.textContent = label.track;
        track.style.display = label.track ? '' : 'none';
      }
    }
    this.el.style.opacity = visible && t < this.hideAt ? '1' : '0';
  }
}
