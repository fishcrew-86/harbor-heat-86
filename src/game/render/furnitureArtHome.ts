import { modules, put, type PieceArt } from './furnitureArt';

/** Seating, bedrooms, kitchens and bathrooms, from art/baku/furniture_home.js */
export const HOME_ART: PieceArt = {
  sofa: ({ p, w, tones }) => {
    const tint = { seat: p.color ?? tones.seat, trim: tones.trim };
    const { at, stretch } = modules(w - 0.5, 0.8);
    return [
      put('sofa_arm', tint, w / 2 - 0.125), put('sofa_arm', tint, 0.125 - w / 2),
      ...at.map((x) => put('sofa_seat', tint, x, 0, 0, 0, [stretch, 1, 1])),
    ];
  },
};
