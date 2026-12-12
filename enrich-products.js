import fs from "node:fs/promises";
import path from "node:path";

const PRODUCTS_PATH = path.resolve(
  process.env.PRODUCTS_PATH || "/Users/Ted/kiddies-sync/data/export/final/products.json"
);
const CLEANED_DIR = path.resolve(
  process.env.CLEANED_DIR || "/Users/Ted/kiddies-sync/data/export/cleaned"
);
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const LIMIT = Number(process.env.LIMIT || "0"); // 0 = all matching rows

function needsEnrichment(row) {
  const n = String(row.name || "").trim();
  const c = String(row.category || "").trim();
  const col = String(row.color || "").trim();
  const genericName = !n || /^kids item\b/i.test(n) || /^item\s*\(/i.test(n);
  return genericName || !c || !col;
}

function cleanTitle(raw, fallbackColor, fallbackCategory) {
  let s = String(raw || "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) {
    s = [fallbackColor, fallbackCategory].filter(Boolean).join(" ").trim() || "Kids Apparel";
  }
  return s
    .split(/\s+/)
    .slice(0, 5)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

async function classifyImage(imagePath, row) {
  const base64Data = (await fs.readFile(imagePath)).toString("base64");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const prompt = [
    "You are cataloging a children's fashion e-commerce store (Kiddies Space GH).",
    "Look at the product image and return ONLY valid JSON with keys:",
    '- "name": 2-4 word storefront product title in Title Case, e.g. "Blue Raglan Tee", "Denim Graphic Jeans", "Black Loafers", "Pink Floral Bag". No emojis, no punctuation, no "kids item" or dates.',
    '- "color": 1-2 word dominant color in Title Case, e.g. "Light Blue", "Denim Blue", "Black", "Red".',
    '- "gender": "Girls" or "Boys".',
    '- "categoryBucket": one of "Tops", "Bottoms", "Dresses & Sets", "Footwear", "Accessories", "Combo deal".',
    `Context sizes: ${(row.sizes || []).join(", ") || "unknown"}.`,
  ].join("\n");

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { inline_data: { mime_type: "image/png", data: base64Data } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  return JSON.parse(text);
}

async function main() {
  if (!GEMINI_API_KEY) {
    throw new Error("Set GEMINI_API_KEY (or GOOGLE_API_KEY) in your environment first.");
  }

  const raw = await fs.readFile(PRODUCTS_PATH, "utf8");
  const products = JSON.parse(raw);
  if (!Array.isArray(products)) {
    throw new Error("products.json must be a top-level array.");
  }

  const backupPath = `${PRODUCTS_PATH}.bak`;
  try {
    await fs.access(backupPath);
  } catch {
    await fs.writeFile(backupPath, raw, "utf8");
    console.log(`Created backup at ${backupPath}`);
  }

  const targets = products
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => needsEnrichment(row));

  const queue = LIMIT > 0 ? targets.slice(0, LIMIT) : targets;
  console.log(`Found ${targets.length} rows needing enrichment. Processing ${queue.length}...`);

  let updated = 0;
  for (const { row, idx } of queue) {
    const imgPath = path.join(CLEANED_DIR, `${row.ref}_1.png`);
    try {
      await fs.access(imgPath);
      const parsed = await classifyImage(imgPath, row);

      const gender = parsed.gender === "Boys" ? "Boys" : "Girls";
      const bucket = parsed.categoryBucket || "Tops";
      const color = String(parsed.color || row.color || "").trim() || "Assorted";
      const name = cleanTitle(parsed.name, color, bucket);

      products[idx] = {
        ...row,
        name,
        color,
        category: `${gender} · ${bucket}`,
      };

      updated += 1;
      console.log(`[OK] ${row.ref} -> "${name}" | ${gender} · ${bucket} | ${color}`);

      if (updated % 10 === 0) {
        await fs.writeFile(PRODUCTS_PATH, JSON.stringify(products, null, 2), "utf8");
      }
    } catch (err) {
      console.error(`[SKIP] ${row.ref}: ${err.message}`);
    }
  }

  await fs.writeFile(PRODUCTS_PATH, JSON.stringify(products, null, 2), "utf8");
  console.log(`Done. Enriched ${updated}/${queue.length} items in ${PRODUCTS_PATH}.`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});