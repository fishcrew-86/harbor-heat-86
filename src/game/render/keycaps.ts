export const keycaps = (keys: string[]): string => keys.map((k) => `<kbd>${k}</kbd>`).join('');
