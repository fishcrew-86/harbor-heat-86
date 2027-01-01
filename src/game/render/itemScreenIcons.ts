/** Line icons for item screens (#542), drawn like the Burner Phone's: 24 x 24 strokes on a coloured tile. */
const GUN = 'M2 9h19v4h-9l-1 3H8l-2 5H2l2-8H2z M14 13v2h-3';
const LONG_GUN = 'M1 10h15l1-2h6v3h-6v2h-4l-2 4H8l1-4H5l-3 4H1z';
const PRINTER = 'M6 9V3h12v6 M3 9h18v9h-3 M6 18H3V9 M6 14h12v7H6z M17 12h.2';
const BED = 'M2 20V6 M2 12h20v8 M2 17h20 M5 12V9h6v3';

export const ICONS: Record<string, string> = {
  // laptop apps
  Darkweb: 'M4 8l2-5h12l2 5 M4 8h16v13H4z M9 12a3 3 0 0 0 6 0',
  Orders: 'M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5 M12 13v9 M7.5 5.5l9 5',
  Fleet: 'M2 6h12v10H2z M14 10h4l4 3v3h-8 M6 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4 M17 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4',
  Hideout: 'M3 11l9-8 9 8 M5 9v12h14V9 M10 21v-6h4v6',
  // tools
  mask: 'M4 5h16v8a8 8 0 0 1-16 0z M7 10h3 M14 10h3 M9 16h6',
  lockpick: 'M3 21l11-11 M14 10l5-7 2 2-7 5 M6 18l2 2',
  keycard: 'M2 5h20v14H2z M2 9h20 M5 14h5 M16 13h3v3h-3z',
  jammer: 'M7 10h10v11H7z M12 10V3 M4 3a11 11 0 0 0 0 7 M20 3a11 11 0 0 1 0 7 M10 14h4 M10 17h4',
  drill: 'M3 5h12v6H3z M15 7h4l3 1-3 1h-4 M6 11l-1 9h5l1-9',
  cutters: 'M7 2l5 9 5-9 M12 11l-4 10 M12 11l4 10 M12 11m-1.3 0a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0',
  light_vest: 'M8 3v4c0 2 8 2 8 0V3 M8 3L5 5v5l1 2v9h12v-9l1-2V5l-3-2 M6 14h12',
  heavy_vest: 'M8 3v3c0 2 8 2 8 0V3 M8 3L3 5v5l3 2v9h12v-9l3-2V5l-5-2 M6 12h12 M8 15h3v4H8z M13 15h3v4h-3z',
  bandage: 'M4 15L15 4l5 5L9 20z M8 11l5 5 M11 8l5 5 M12 11v2',
  medkit: 'M3 8h18v12H3z M9 8V5h6v3 M12 11v6 M9 14h6',
  smoke: 'M8 12h8v9H8z M10 12V9h4v3 M8 15h8 M12 6c-3 0-3-3 0-3 M15 7c3 0 4-3 1-4',
  flash: 'M9 11h6v10H9z M10 11V9h4v2 M9 15h6 M12 2v3 M5 4l2 2 M19 4l-2 2 M3 9h3 M18 9h3',
  crowbar: 'M4 20l2 2 M5 21L17 7c1.5-2 1-4-1-4.5 M17 7c1-1.500 3-1.500 4 0',
  bat: 'M4 20l2 1.500 M5 20.500L10 13c2-3 4-8 6-10a2.600 2.600 0 0 1 4 3.300c-2 2.200-6 5-8.500 8L6.500 21',
  rod: 'M3 21L20 3 M20 3c2 5 1 9 0 12 M20 15a1.6 1.6 0 1 0 1 2 M7 17a2 2 0 1 0 1 1',
  // guns
  sidearm: GUN, smg: 'M2 8h20v4h-8v8h-3v-8H8l-1 5H3l1-5H2z', shotgun: LONG_GUN, bolt_rifle: LONG_GUN + ' M8 8h5V6H8z',
  assault_rifle: LONG_GUN + ' M12 13l1 6h3l-1-6', machine_gun: LONG_GUN + ' M11 13h5v5h-5z M19 11l-2 6 M20 11l2 6',
  suppressor: 'M3 9h15v6H3z M18 11h4v2h-4z M7 9v6 M11 9v6 M15 9v6',
  // home
  printer_small: PRINTER, printer_medium: PRINTER, printer_huge: PRINTER,
  fleet_screen: 'M2 4h20v13H2z M8 21h8 M12 17v4 M5 13l4-4 3 2 6-4',
  power_cooler: 'M4 3h16v18H4z M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M12 7v10 M7 12h10',
  battery_bank: 'M2 8h20v12H2z M5 8V5h3v3 M16 8V5h3v3 M4 14h5 M15 14h5 M17.500 11.500v5',
  cyber_bench: 'M2 12h20v3H2z M4 15v6 M20 15v6 M6 12V5h7v7 M16 12l3-7',
  vent_filter: 'M4 3h16v18H4z M7 6h10 M7 9h10 M12 15.500m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0 M12 12v7 M8.500 15.500h7',
  rat_pen: 'M3 16c0-6 5-9 10-8l3-3 1 3c2 1 4 3 5 5l-3 2c-1 2-3 3-5 3H6c-3 0-4 1-4 4 M18 11h.2 M8 18v2 M14 18v2',
  Sell: 'M3 4h8l10 10-7 7L3 11z M7 8h.2',
  tool_locker: 'M5 2h14v20H5z M12 2v20 M7 5h3 M7 7h3 M14 5h3 M14 7h3 M10 13v2 M14 13v2',
  bed_mattress: BED, bed_mid: BED, bed_top: BED + ' M2 6h3',
  shoebox: 'M2 8h20v4H2z M4 12v8h16v-8 M9 15h6', lockbox: 'M3 9h18v11H3z M8 9V6h8v3 M12 13v3',
  strongbox: 'M3 4h18v16H3z M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M12 8v2 M6 20v2 M18 20v2',
  key_rack: 'M3 4h18v5H3z M7 9v3 M12 9v3 M17 9v3 M7 12a2 2 0 1 0 .1 0 M17 12a2 2 0 1 0 .1 0',
  // the Corkboard's records
  record_fish: 'M2 12c4-7 11-7 15 0c-4 7-11 7-15 0z M17 12l5-4v8z M6.500 11h.2 M11 8c1 3 1 5 0 8',
  record_jump: 'M1 21h7v-5z M17 21h6v-3h-6z M6 11l11-5 1 3-11 5z M9 9l2-4 4-1 1 2 M9 14m-1.500 0a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0 M16 11m-1.500 0a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0',
  record_score: 'M7 4h10l5 6-10 11L2 10z M2 10h20 M7 4l5 6 5-6 M12 10v11',
  record_heat: 'M4 19h16v-3l-3-1-2-4H9l-2 4-3 1z M9 8h6v3H9z M12 8V6 M5 6L3 4 M19 6l2-2 M12 3V1 M7 16h.2 M17 16h.2',
  record_freight: 'M1 16V4h13v12z M14 8h5l4 5v3h-9 M6 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M18 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M4 10h7 M9 7.500l2.500 2.500-2.500 2.500',
  corkboard: 'M2 4h20v16H2z M5 8h5v6H5z M14 10h5v6h-5z M7.5 8l9 2',
  laptop: 'M5 4h14v11H5z M2 19h20l-3-4H5z',
  security_manual: 'M6 3h15v18H6z M3 6h5 M3 10h5 M3 14h5 M3 18h5 M11 7h7 M11 11c3 0 2 5 4 5h3',
  // goods and cars
  crate: 'M3 7h18v13H3z M3 7l3-4h12l3 4 M9 7v13 M15 7v13',
  cash: 'M2 6h20v12H2z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M5 9v6 M19 9v6',
  sedan: 'M2 16v-4l4-1 3-5h7l4 5 2 1v4z M7 16m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M17 16m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  coupe: 'M1 16v-3l6-2 4-4h6l3 4 3 2v3z M6 16m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M18 16m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  van: 'M2 16V5h14l5 6v5z M16 5v6h5 M7 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M17 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  truck: 'M1 16V4h13v12z M14 8h5l4 5v3h-9 M6 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M18 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  // the fleet's yard and stops
  yard: 'M2 21V9l10-5 10 5v12 M6 21v-8h12v8 M6 17h12',
  anchor: 'M12 8v13 M12 3.500m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M8 11h8 M4 14c0 4 4 7 8 7s8-3 8-7',
  shop: 'M4 10v11h16V10 M3 4h18l1 6H2z M8 4v6 M16 4v6 M9 21v-6h6v6',
  // Fronts
  laundromat: 'M4 2h16v20H4z M4 7h16 M7 4.5h3 M17 4.5h.2 M12 14.5m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M7.5 15c2-2 3 1 5 0s3-1 4-.5',
  pawn_shop: 'M12 2v4 M5 9h14 M12 6l-7 3 M12 6l7 3 M5 13m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M19 13m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12 18m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12 9v6',
  auto_respray: 'M8 9h8v13H8z M10 9V5h4v4 M14 6h2 M19 3h.1 M19 6h.1 M19 9h.1 M22 4.500h.1 M22 7.500h.1',
};
ICONS.police = ICONS.sedan;

export function icon(name: string, color = ''): string {
  const path = ICONS[name] ?? ICONS.crate;
  const svg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  return color ? `<i class="is-tile" style="--ink:${color}">${svg}</i>` : svg;
}
