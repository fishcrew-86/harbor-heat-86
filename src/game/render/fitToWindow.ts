/** Draws an open panel at `scale`, or smaller if it would be taller than the window, so its title and Close button stay on screen. */
export function fitToWindow(el: HTMLElement, scale = 1): void {
  el.style.zoom = '';
  el.style.maxHeight = 'none'; // a cap in vh would shrink with the zoom and push the panel off centre
  const room = window.innerHeight * 0.97;
  const tall = Math.max(el.offsetHeight, el.scrollHeight);
  const zoom = Math.min(scale, room / tall);
  if (zoom !== 1) el.style.zoom = zoom.toFixed(3);
  // zooming in also stretches the sizes inside that follow the window (vh)
  const drawn = zoom > 1 ? el.offsetHeight * zoom : 0;
  if (drawn > room) el.style.zoom = (zoom * room / drawn).toFixed(3);
}
