/** Whether a browser says it can unpack Brotli. The build leaves a `.br` beside every file that shrinks (vite.config.mjs). */
export const takesBrotli = (accept: string | string[] | undefined): boolean => String(accept ?? '').split(',').some((one) => {
  const [name, ...rest] = one.trim().toLowerCase().split(/\s*;\s*/);
  return name === 'br' && !rest.some((p) => /^q=0(\.0*)?$/.test(p));
});
