// Size names in the catalog are free text ("7Y", "6-7 years (122 cm)",
// "28.5", "XL"), so they're grouped and ordered here for display.
export const SIZE_GROUPS = ["Age", "Clothing", "Shoe", "Other"] as const;
export type SizeGroup = (typeof SIZE_GROUPS)[number];

const LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

export function sizeGroup(size: string): SizeGroup {
  if (/month|mths|year|yrs|\d\s*y\b/i.test(size)) return "Age";
  if (LETTERS.includes(size.trim().toUpperCase())) return "Clothing";
  if (/^\d/.test(size.trim())) return "Shoe";
  return "Other";
}

function rank(size: string): number {
  const group = sizeGroup(size);
  const letter = LETTERS.indexOf(size.trim().toUpperCase());
  if (letter >= 0) return letter;
  const number = parseFloat(size.replace(",", "."));
  if (Number.isNaN(number)) return 0;
  // Ages compare in months.
  return group === "Age" && !/month|mths/i.test(size) ? number * 12 : number;
}

export function compareSizes(a: string, b: string): number {
  return (
    SIZE_GROUPS.indexOf(sizeGroup(a)) - SIZE_GROUPS.indexOf(sizeGroup(b)) ||
    rank(a) - rank(b) ||
    a.localeCompare(b)
  );
}
