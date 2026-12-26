import { RADIO_STATIONS } from '../data/radioStations';
import { JUMP_SEC, nowPlaying, playRate, type RadioNow } from '../sim/carRadio';
import { radioVolume } from './radioVolume';

/**
 * Where the tracks are streamed from. They ship in public/radio for now; to stream them from the game server or another
 * host later, build with VITE_RADIO_URL (another origin must send CORS headers, or the browser plays silence).
 */
const RADIO_URL = `${(import.meta.env?.VITE_RADIO_URL ?? 'radio').replace(/\/$/, '')}/`;

/** At full volume the music still sits under engines and shots */
const FULL_GAIN = 0.5;
const DUCKED = 0.28;
const RETRY_SEC = 5;
const STATIC_SEC = 0.45;

/** Plays the radio of the vehicle you sit in: one streamed <audio>, so only the song on air is ever downloaded. */
export class RadioPlayer {
  private readonly el = new Audio();
  private readonly music: GainNode;
  private readonly duck: GainNode;
  private readonly volume: GainNode;
  private readonly noise: AudioBuffer;
  private file = '';
  private setting = '';
  private seekPending = false;
  private nextSeek = 0;
  private retryAt = 0;
  private quietSince = 0;
  /** The song on air couldn't be loaded */
  noSignal = false;

  constructor(private readonly ctx: AudioContext) {
    this.el.crossOrigin = 'anonymous';
    this.el.preload = 'auto';
    this.el.onerror = () => {
      this.noSignal = true;
      this.retryAt = ctx.currentTime + RETRY_SEC;
    };
    this.el.onplaying = () => { this.noSignal = false; };
    this.music = ctx.createGain();
    this.duck = ctx.createGain();
    this.volume = ctx.createGain();
    this.music.gain.value = this.volume.gain.value = 0;
    ctx.createMediaElementSource(this.el).connect(this.music).connect(this.duck).connect(this.volume).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * STATIC_SEC), ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Once a frame. `now` is null away from a vehicle; `ducked` keeps the music under a phone or a siren. */
  update(now: RadioNow | null, ducked: boolean): void {
    const t = this.ctx.currentTime;
    const level = radioVolume();
    this.volume.gain.setTargetAtTime(level * level * FULL_GAIN, t, 0.04);
    this.duck.gain.setTargetAtTime(ducked ? DUCKED : 1, t, 0.15);
    const setting = now?.setting ?? '';
    if (setting !== this.setting) {
      if (this.setting && setting) this.hiss(t);
      this.setting = setting;
    }
    const onAir = now && now.setting !== 'off' ? nowPlaying(RADIO_STATIONS[now.setting].tracks, now.sec) : null;
    if (!onAir) {
      this.noSignal = Boolean(now && now.setting !== 'off');
      this.music.gain.setTargetAtTime(0, t, 0.12);
      this.quietSince ||= t;
      if (!this.el.paused && t - this.quietSince > 0.6) this.el.pause();
      return;
    }
    this.quietSince = 0;
    if (onAir.track.file !== this.file || (this.noSignal && t > this.retryAt)) {
      this.file = onAir.track.file;
      this.retryAt = t + RETRY_SEC;
      this.music.gain.cancelScheduledValues(t);
      this.music.gain.setValueAtTime(0, t);
      this.el.src = RADIO_URL + this.file;
      this.seekPending = true;
    }
    if (this.el.readyState >= HTMLMediaElement.HAVE_METADATA) {
      const ahead = this.el.currentTime - onAir.offsetSec;
      const rate = playRate(ahead);
      if (this.el.playbackRate !== rate) this.el.playbackRate = rate;
      if (this.seekPending || (Math.abs(ahead) > JUMP_SEC && t > this.nextSeek)) {
        this.el.currentTime = Math.min(onAir.offsetSec, Math.max(0, this.el.duration - 0.05));
        this.seekPending = false;
        this.nextSeek = t + 3;
      }
    }
    if (this.el.paused && !this.el.ended && !this.noSignal) void this.el.play().catch(() => {});
    if (!this.seekPending) this.music.gain.setTargetAtTime(1, t, 0.12);
  }

  /** The static between stations */
  private hiss(t: number): void {
    const src = this.ctx.createBufferSource();
    const band = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = this.noise;
    band.type = 'bandpass';
    band.frequency.setValueAtTime(1400, t);
    band.frequency.exponentialRampToValueAtTime(3800, t + STATIC_SEC);
    band.Q.value = 0.7;
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.setValueAtTime(0.35, t + STATIC_SEC * 0.5);
    gain.gain.linearRampToValueAtTime(0, t + STATIC_SEC);
    src.connect(band).connect(gain).connect(this.volume);
    src.start(t);
  }

  /** The page is hidden or closing: stop at once */
  silence(): void {
    this.el.pause();
  }
}
