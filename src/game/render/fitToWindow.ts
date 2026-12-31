/** Shrinks an open panel that is taller than the window, so its title and Close button stay on screen. */
export function fitToWindow(el: HTMLElement): void {
  el.style.zoom = '';
  if (el.classList.contains('is-trunk')) return; // pointer targets track the 3D viewport
  el.style.maxHeight = 'none'; // a cap in vh would shrink with the zoom and push the panel off centre
  const room = window.innerHeight * 0.97;
  const tall = Math.max(el.offsetHeight, el.scrollHeight);
  if (tall > room) el.style.zoom = (room / tall).toFixed(3);
}
