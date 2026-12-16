"use server";

import { revalidatePath } from "next/cache";
import { prisma, type PaymentMethod, type SaleChannel } from "@luxe/database";
import { canDo, getSessionAdmin } from "@/lib/permissions";

const CHANNELS: SaleChannel[] = ["WALK_IN", "WHATSAPP", "INSTAGRAM"];
const METHODS: PaymentMethod[] = ["CASH", "MOBILE_MONEY", "BANK_TRANSFER"];

export interface SaleProduct {
  id: string;
  name: string;
  image: string | null;
  variants: { id: string; size: string; colorName: string; priceGhs: number; quantity: number }[];
}

export async function searchSaleProducts(query: string): Promise<SaleProduct[]> {
  const admin = await getSessionAdmin();
  if (!admin || !canDo(admin, "ORDERS_RECORD_SALE")) return [];
  const term = query.trim();
  if (term.length < 2) return [];

  // Hidden products are included: the shop can sell them in person.
  const products = await prisma.product.findMany({
    where: { deletedAt: null, name: { contains: term, mode: "insensitive" } },
    include: { variants: { orderBy: [{ colorName: "asc" }, { size: "asc" }] } },
    orderBy: { name: "asc" },
    take: 15,
  });
  return products.map((product) => ({
    id: product.id,
    name: product.name,
    image: product.images[0] ?? null,
    variants: product.variants.map(({ id, size, colorName, priceGhs, quantity }) => ({
      id,
      size,
      colorName,
      priceGhs,
      quantity,
    })),
  }));
}

export interface RecordSaleInput {
  // Made by the screen once per sale, so retrying can't record it twice.
  clientRef: string;
  channel: SaleChannel;
  paymentMethod: PaymentMethod;
  items: { variantId: string; quantity: number; priceGhs: number }[];
  name: string;
  phone: string;
  // Null when the customer took the items away.
  delivery: { address: string } | null;
  // YYYY-MM-DD, for entering past sales from the book. Empty means now.
  soldOn: string;
}

class SaleError extends Error {}

export async function recordSale(
  input: RecordSaleInput,
): Promise<{ error?: string; orderNumber?: number }> {
  const admin = await getSessionAdmin();
  if (!admin) return { error: "Please sign in again." };
  if (!canDo(admin, "ORDERS_RECORD_SALE")) return { error: "You don't have permission to record sales." };

  if (!input.clientRef) return { error: "Refresh the page and try again." };
  if (!CHANNELS.includes(input.channel)) return { error: "Choose where it was sold." };
  if (!METHODS.includes(input.paymentMethod)) return { error: "Choose how they paid." };
  if (!input.items.length) return { error: "Add at least one item." };
  if (
    input.items.some(
      (item) => !Number.isInteger(item.quantity) || item.quantity < 1 || !Number.isInteger(item.priceGhs) || item.priceGhs < 0,
    )
  ) {
    return { error: "Check the quantity and price of each item." };
  }

  const name = input.name.trim();
  const phone = input.phone.trim();
  const address = input.delivery?.address.trim() ?? "";
  if (input.delivery && (!name || !phone || !address)) {
    return { error: "A delivery needs a name, phone number and address." };
  }

  let createdAt = new Date();
  if (input.soldOn && input.soldOn !== createdAt.toISOString().slice(0, 10)) {
    // Ghana is on GMT, so midday UTC is midday there.
    const picked = new Date(`${input.soldOn}T12:00:00Z`);
    if (Number.isNaN(picked.getTime()) || picked > createdAt) return { error: "The sale date can't be in the future." };
    createdAt = picked;
  }

  const author = await prisma.adminUser.findUnique({ where: { id: admin.id }, select: { name: true } });
  const existing = () =>
    prisma.order.findUnique({ where: { clientRef: input.clientRef }, select: { orderNumber: true } });
  const already = await existing();
  if (already) return { orderNumber: already.orderNumber };

  try {
    const order = await prisma.$transaction(async (tx) => {
      const items: { productId: string; variantId: string; quantity: number; priceGhs: number }[] = [];
      for (const line of input.items) {
        const variant = await tx.productVariant.findUnique({
          where: { id: line.variantId },
          include: { product: true },
        });
        if (!variant || variant.product.deletedAt) throw new SaleError("One of the items no longer exists.");
        const label = `${variant.product.name} (${variant.size}, ${variant.colorName})`;
        if (admin.role !== "OWNER" && line.priceGhs !== variant.priceGhs) {
          throw new SaleError(`Only the owner can change a price. Check the price of ${label}.`);
        }
        // Takes the stock only if there is enough, even if the website sells it at the same moment.
        const taken = await tx.productVariant.updateMany({
          where: { id: variant.id, quantity: { gte: line.quantity } },
          data: { quantity: { decrement: line.quantity } },
        });
        if (taken.count === 0) throw new SaleError(`Not enough stock for ${label}.`);
        items.push({ productId: variant.productId, variantId: variant.id, quantity: line.quantity, priceGhs: line.priceGhs });
      }

      const total = items.reduce((sum, item) => sum + item.priceGhs * item.quantity, 0);
      const status = input.delivery ? "PLACED" : "DELIVERED";
      return tx.order.create({
        data: {
          clientRef: input.clientRef,
          channel: input.channel,
          paymentMethod: input.paymentMethod,
          paymentStatus: "PAID",
          status,
          recordedByName: author?.name ?? null,
          contactName: name || null,
          contactPhone: phone || null,
          deliveryAddress: address,
          subtotalGhs: total,
          shippingGhs: 0,
          totalGhs: total,
          createdAt,
          items: { create: items },
          // Gives Undo something to go back to if the sale is cancelled by mistake.
          statusHistory: { create: { status, createdAt } },
        },
      });
    });
    revalidatePath("/orders");
    revalidatePath("/products", "layout");
    revalidatePath("/");
    return { orderNumber: order.orderNumber };
  } catch (error) {
    if (error instanceof SaleError) return { error: error.message };
    // A second tap that arrived while the first was still saving.
    const saved = await existing();
    if (saved) return { orderNumber: saved.orderNumber };
    console.error("[record sale]", error);
    return { error: "Couldn't save the sale. Nothing was changed. Try again." };
  }
}
