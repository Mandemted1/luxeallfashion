// Size names in the catalog are free text ("7Y", "6-7 years (122 cm)",
// "28.5", "XL"), so they're grouped and ordered here for display.
export const SIZE_GROUPS = ["Age", "Clothing", "Shoe", "Other"] as const;
export type SizeGroup = (typeof SIZE_GROUPS)[number];

const LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

// "3XL" and "XXXL" are the same size written two ways.
const letterRank = (size: string) =>
  LETTERS.indexOf(size.trim().toUpperCase().replace(/^2XL$/, "XXL").replace(/^3XL$/, "XXXL"));

// "0-3M", "6-12M" or "9M". A bare number above 24 isn't treated as months.
const SHORT_MONTHS = /^(\d{1,2}\s*-\s*\d{1,2}|1?\d|2[0-4])\s*m$/i;
const isMonths = (size: string) => /month|mths/i.test(size) || SHORT_MONTHS.test(size.trim());

export function sizeGroup(size: string): SizeGroup {
  if (isMonths(size) || /year|yrs|\d\s*y\b/i.test(size)) return "Age";
  if (letterRank(size) >= 0) return "Clothing";
  if (/^\d/.test(size.trim())) return "Shoe";
  return "Other";
}

function rank(size: string): number {
  const group = sizeGroup(size);
  const letter = letterRank(size);
  if (letter >= 0) return letter;
  const number = parseFloat(size.replace(",", "."));
  if (Number.isNaN(number)) return 0;
  // Ages compare in months.
  return group === "Age" && !isMonths(size) ? number * 12 : number;
}

export function compareSizes(a: string, b: string): number {
  return (
    SIZE_GROUPS.indexOf(sizeGroup(a)) - SIZE_GROUPS.indexOf(sizeGroup(b)) ||
    rank(a) - rank(b) ||
    a.localeCompare(b)
  );
}
