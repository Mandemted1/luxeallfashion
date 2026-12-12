import type { Brand } from "@/lib/brands";

export interface CategoryCandidate {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  brand: string;
}

export interface HarvestedProductRow {
  ref: string;
  name: string;
  brand?: string;
  category?: string;
  color?: string;
  colorHex?: string;
  sizes?: string[];
  price?: string | number;
  currency?: string;
  description?: string;
  images: string[];
}

const SYNONYMS: Record<string, string[]> = {
  footwear: ["footwear", "shoes", "shoe", "ballet", "flats", "loafers", "trainers", "sneakers", "boots", "sandals"],
  dresses: ["dresses", "dress", "rompers", "romper", "playsuits", "playsuit"],
  sets: ["sets", "set", "co-ords", "coord", "tracksuits", "tracksuit"],
  tops: ["tops", "top", "jumpers", "jumper", "sweaters", "sweater", "sweatshirts", "sweatshirt", "shirts", "shirt", "hoodies", "hoodie"],
  bottoms: ["bottoms", "bottom", "jeans", "trousers", "joggers", "shorts", "skirts", "skirt"],
  outerwear: ["outerwear", "coats", "coat", "jackets", "jacket", "puffers", "puffer"],
};

const COLOR_PALETTE: { name: string; hex: string; rx: RegExp }[] = [
  { name: "Black", hex: "#151515", rx: /\b(black|charcoal|jet|noir)\b/i },
  { name: "White", hex: "#F5F5F5", rx: /\b(white|ivory|cream|off-?white)\b/i },
  { name: "Brown", hex: "#6E472B", rx: /\b(brown|tan|camel|mocha|coffee|chocolate)\b/i },
  { name: "Blue", hex: "#2B5B84", rx: /\b(blue|navy|denim|indigo|sky|royal)\b/i },
  { name: "Pink", hex: "#F4A4B8", rx: /\b(pink|rose|blush|magenta)\b/i },
  { name: "Red", hex: "#C83232", rx: /\b(red|crimson|burgundy|wine|maroon)\b/i },
  { name: "Green", hex: "#2E6F40", rx: /\b(green|olive|emerald|sage|mint|khak[iy])\b/i },
  { name: "Yellow", hex: "#E5B82A", rx: /\b(yellow|gold|mustard|lemon)\b/i },
  { name: "Grey", hex: "#8A8F98", rx: /\b(grey|gray|ash|silver|heather)\b/i },
  { name: "Purple", hex: "#6B4C9A", rx: /\b(purple|lilac|lavender|plum|violet)\b/i },
  { name: "Orange", hex: "#E06D2B", rx: /\b(orange|peach|apricot|coral|rust)\b/i },
  { name: "Beige", hex: "#D8C7B2", rx: /\b(beige|nude|sand|oatmeal)\b/i },
];

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function resolveVariantColor(
  row: HarvestedProductRow,
  fallbackHex = "#151515",
): { colorName: string; colorHex: string } {
  const explicitName = String(row.color || "").trim();
  const explicitHex = String(row.colorHex || "").trim();
  const searchText = `${explicitName} ${row.name || ""} ${row.description || ""} ${row.category || ""}`;
  const detected = COLOR_PALETTE.find((c) => c.rx.test(searchText));

  if (explicitName && !/^(assorted|default|multi|multicolor|mixed)$/i.test(explicitName)) {
    const exact = COLOR_PALETTE.find(
      (c) => c.name.toLowerCase() === explicitName.toLowerCase(),
    );
    return {
      colorName: exact ? exact.name : explicitName,
      colorHex: explicitHex || exact?.hex || detected?.hex || fallbackHex,
    };
  }

  if (detected) {
    return {
      colorName: detected.name,
      colorHex: explicitHex || detected.hex,
    };
  }

  return {
    colorName: explicitName || "Assorted",
    colorHex: explicitHex || fallbackHex,
  };
}

/**
 * Returns a matching CategoryCandidate ONLY when confidence is clear;
 * otherwise returns null so the caller leaves it uncategorized/inactive.
 */
export function resolveCategoryForRow(
  hint: string | undefined,
  productName: string,
  categoriesForBrand: CategoryCandidate[],
): CategoryCandidate | null {
  const raw = `${hint || ""} ${productName}`.trim();
  const norm = normalize(raw);
  if (!norm || categoriesForBrand.length === 0) return null;

  const byId = new Map(categoriesForBrand.map((c) => [c.id, c]));

  // 1. Direct name/slug match
  for (const cat of categoriesForBrand) {
    const nName = normalize(cat.name);
    const nSlug = normalize(cat.slug);
    if ((nName && norm.includes(nName)) || (nSlug && norm.includes(nSlug))) {
      return cat;
    }
  }

  // 2. Synonym + optional parent (e.g., "girls" / "boys") match
  const wantsBoys = /\b(boys?|baby boys?|mini boys?)\b/.test(norm);
  const wantsGirls = /\b(girls?|baby girls?|mini girls?)\b/.test(norm);

  for (const [, words] of Object.entries(SYNONYMS)) {
    if (!words.some((w) => new RegExp(`\\b${w}\\b`).test(norm))) continue;

    const matchingCats = categoriesForBrand.filter((cat) => {
      const target = `${normalize(cat.name)} ${normalize(cat.slug)}`;
      return words.some((w) => new RegExp(`\\b${w}\\b`).test(target));
    });

    if (matchingCats.length === 1) return matchingCats[0];

    if (matchingCats.length > 1 && (wantsBoys || wantsGirls)) {
      const genderWord = wantsBoys ? "boy" : "girl";
      const parentMatched = matchingCats.find((cat) => {
        const parent = cat.parentId ? byId.get(cat.parentId) : null;
        const parentText = parent ? `${normalize(parent.name)} ${normalize(parent.slug)}` : "";
        return parentText.includes(genderWord);
      });
      if (parentMatched) return parentMatched;
    }
  }

  return null;
}

export function buildVariantsFromRow(
  row: HarvestedProductRow,
  opts: { ghsRate: number; defaultStock: number; defaultColorHex?: string },
) {
  const rawPrice = Number(row.price);
  const majorAmount = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 1;
  // Store in pesewas (minor units), matching ProductVariant.priceGhs
  const priceGhs = Math.max(100, Math.round(majorAmount * opts.ghsRate * 100));
  const fallbackHex = (opts.defaultColorHex || "#151515").trim();
  const { colorName, colorHex } = resolveVariantColor(row, fallbackHex);
  const sizes = (row.sizes && row.sizes.length > 0 ? row.sizes : ["One Size"]).slice(0, 12);

  return sizes.map((size) => ({
    size: size.trim(),
    colorName,
    colorHex,
    priceGhs,
    quantity: Math.max(0, Math.round(opts.defaultStock)),
  }));
}

export function isBrandKey(v: string): v is Brand {
  return v === "og-luxemen" || v === "chicstyle" || v === "kiddies-space-gh";
}