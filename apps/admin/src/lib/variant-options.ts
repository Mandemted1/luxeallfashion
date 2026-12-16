import type { Brand } from "@/lib/brands";

// Picking from a list keeps one spelling per colour and size across the shop.
export const COLOR_OPTIONS = [
  ["Black", "#151515"],
  ["White", "#ffffff"],
  ["Off White", "#f4f0e6"],
  ["Grey", "#8c8c8c"],
  ["Silver", "#c9ccd1"],
  ["Beige", "#d9c7a7"],
  ["Brown", "#6b4a32"],
  ["Red", "#c62828"],
  ["Burgundy", "#6d1a2c"],
  ["Pink", "#ef9ab5"],
  ["Orange", "#e8741e"],
  ["Yellow", "#f2c830"],
  ["Gold", "#c9a227"],
  ["Green", "#2e7d46"],
  ["Olive", "#6b7036"],
  ["Light Blue", "#a9cdee"],
  ["Blue", "#2457c5"],
  ["Denim Blue", "#4a6c92"],
  ["Navy", "#1b2a4a"],
  ["Purple", "#6a3d9a"],
  ["Multicolor", "#b0779a"],
  ["Assorted", "#9ca3af"],
] as const;

export const colorHexFor = (name: string) =>
  COLOR_OPTIONS.find(([option]) => option === name)?.[1] ?? "#151515";

export type SizeGroup = "Clothing" | "Shoes" | "Waist" | "Age" | "Kids shoes";

export const SIZE_GROUPS: Record<SizeGroup, string[]> = {
  Clothing: ["XS", "S", "M", "L", "XL", "XXL", "3XL", "One Size"],
  Shoes: ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"],
  Waist: ["28", "30", "32", "34", "36", "38", "40"],
  Age: ["0-3M", "3-6M", "6-12M", "1Y", "2Y", "3Y", "4Y", "5Y", "6Y", "6-7Y", "7-8Y", "8-9Y", "9-10Y", "11-12Y", "One Size"],
  "Kids shoes": ["24", "25", "26", "27", "28", "29", "30", "31", "32", "33", "34", "35"],
};

export function sizeGroupsFor(brand: Brand): SizeGroup[] {
  return brand === "kiddies-space-gh" ? ["Age", "Kids shoes", "Clothing"] : ["Clothing", "Shoes", "Waist"];
}

export function defaultSizeGroup(brand: Brand, categoryName: string): SizeGroup {
  const shoes = /shoe|sneaker|loafer|sandal|heel|boot|slipper|footwear/i.test(categoryName);
  if (brand === "kiddies-space-gh") return shoes ? "Kids shoes" : "Age";
  return shoes ? "Shoes" : "Clothing";
}

// Bags, watches and the like come in one size unless someone says otherwise.
export const isSizeless = (categoryName: string) =>
  /accessor|bag|jewel|watch|wallet|purse|perfume|sunglass|cap|hat/i.test(categoryName);

// A picked shade is named after the closest listed colour, so nothing is typed.
export function nearestColorName(hex: string): string {
  const rgb = (value: string) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = "Black";
  let bestDistance = Infinity;
  for (const [name, option] of COLOR_OPTIONS) {
    if (name === "Multicolor" || name === "Assorted") continue;
    const [r2, g2, b2] = rgb(option);
    // Weighted roughly the way eyes judge difference.
    const distance = 2 * (r - r2) ** 2 + 4 * (g - g2) ** 2 + 3 * (b - b2) ** 2;
    if (distance < bestDistance) [best, bestDistance] = [name, distance];
  }
  return best;
}

// Numbers count up; letters and ages follow the order of the lists above.
export function compareVariantSizes(a: string, b: string): number {
  const numeric = /^\d+(\.\d+)?$/;
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b);
  const all: string[] = Object.values(SIZE_GROUPS).flat();
  const rank = (size: string) => (all.indexOf(size) + 1 || all.length + 1);
  return rank(a) - rank(b) || a.localeCompare(b, undefined, { numeric: true });
}
