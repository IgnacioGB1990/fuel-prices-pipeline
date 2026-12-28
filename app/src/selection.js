// Colour of the station the user clicked, the same in the map, the scatter and the list.
// Bright yellow: it cannot be confused with the blue (cheap) / red (dear) scale or the black 1-2-3.
export const SELECTED = '#ffcc00';

// Where a station stands in its zone: position in the price ranking and share of stations that are dearer
export function priceStanding(candidates, selected) {
  const position = candidates.findIndex((c) => c.s.id === selected.s.id) + 1;
  const dearer = candidates.filter((c) => c.price > selected.price).length;
  return { position, total: candidates.length, dearerPct: Math.round((dearer / candidates.length) * 100) };
}
