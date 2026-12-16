// Stock is held per colour and size. Kept apart from catalog.ts (which
// imports the database client) so client components can use these.

export type VariantStock = Record<string, number>;

export function variantKey(size: string, colorName?: string): string {
  return `${colorName ?? "Default"}|${size}`;
}

export function stockFor(stock: VariantStock, size: string, colorName?: string): number {
  return stock[variantKey(size, colorName)] ?? 0;
}
