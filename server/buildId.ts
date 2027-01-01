/** Which build a page is from: vite.config.mjs writes it into index.html. Undefined with `npm run dev` and older releases (#932). */
export const buildIn = (html: string): string | undefined => /<meta name="build" content="([\w-]{1,64})"/.exec(html)?.[1];
