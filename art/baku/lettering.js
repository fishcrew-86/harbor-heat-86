// Painted block lettering for vehicles built with Baku: one flat quad per stroke, in the group 'body'.
const range = (n) => Array.from({ length: n }, (_, i) => i);
const FONT = {
  A: [[0, 0, 0, .7], [0, .7, .3, 1], [.3, 1, .7, 1], [.7, 1, 1, .7], [1, .7, 1, 0], [0, .4, 1, .4]], B: [[0, 0, 0, 1], [0, 1, .85, 1], [.85, 1, .85, .5], [0, .5, 1, .5], [1, .5, 1, 0], [1, 0, 0, 0]],
  C: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]], E: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [0, .5, .8, .5]], H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, .5, 1, .5]], I: [[.5, 0, .5, 1]],
  K: [[0, 0, 0, 1], [0, .4, 1, 1], [.35, .6, 1, 0]], N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  P: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .5], [1, .5, 0, .5]], R: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .5], [1, .5, 0, .5], [.45, .5, 1, 0]], S: [[1, 1, 0, 1], [0, 1, 0, .5], [0, .5, 1, .5], [1, .5, 1, 0], [1, 0, 0, 0]],
  T: [[0, 1, 1, 1], [.5, 1, .5, 0]], U: [[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 1, 1]], G: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 1, .42], [1, .42, .6, .42], [1, 1, 1, .82]], W: [[0, 1, .22, 0], [.22, 0, .5, .75], [.5, .75, .78, 0], [.78, 0, 1, 1]], Y: [[0, 1, .5, .5], [1, 1, .5, .5], [.5, .5, .5, 0]], 8: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0], [0, .5, 1, .5]], 6: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 1, .5], [1, .5, 0, .5]],
};
/** how much wider than the rest a letter is, or a W closes up into a V */
const extra = (ch, wide = {}) => wide[ch] ?? (ch === 'W' ? 0.33 : 0);
export const textWidth = (s, h, wide) => [...s].reduce((w, ch) => w + h * (0.78 + extra(ch, wide)), 0) - h * 0.23;
/** place(u, v): u along the line from its middle, v up from its foot */
export const lettering = (sheet, wide) => (mat, s, h, place, dir) => {
  const t = h * 0.095, v = [], f = [];
  let u0 = -textWidth(s, h, wide) / 2;
  for (const ch of s) {
    const w = h * (0.55 + extra(ch, wide));
    for (const [a, b, c, d] of FONT[ch] ?? []) {
      const p = [u0 + t + a * (w - 2 * t), t + b * (h - 2 * t)], q = [u0 + t + c * (w - 2 * t), t + d * (h - 2 * t)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), e = [(q[0] - p[0]) / l * t, (q[1] - p[1]) / l * t];
      f.push(range(4).map((i) => v.length + i));
      v.push(place(p[0] - e[0] - e[1], p[1] - e[1] + e[0]), place(p[0] - e[0] + e[1], p[1] - e[1] - e[0]), place(q[0] + e[0] + e[1], q[1] + e[1] - e[0]), place(q[0] + e[0] - e[1], q[1] + e[1] + e[0]));
    }
    u0 += h * (0.78 + extra(ch, wide));
  }
  sheet('body', mat, v, f, () => dir);
};
