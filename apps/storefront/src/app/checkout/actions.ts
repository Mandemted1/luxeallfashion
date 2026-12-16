"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { prisma, type Brand as PrismaBrand } from "@luxe/database";
import type { CartItem } from "@/lib/cart-context";
import { auth } from "@/lib/auth";
import { findCustomerByEmail, normalizeEmail } from "@/lib/customer-email";
import { resolveDiscountCode } from "@/lib/discount";
import { markOrderPaid } from "@/lib/order-fulfillment";
import { initializeTransaction } from "@/lib/paystack";
import { isValidPhone } from "@/lib/phone";
import { isRateLimited } from "@/lib/rate-limit";

export type PaymentMethod = "mobile_money" | "card";

interface CheckoutInput {
  fullName: string;
  email: string;
  phone: string;
  deliveryRegionId: string;
  address: string;
  items: CartItem[];
  discountCode?: string;
  paymentMethod: PaymentMethod;
}

interface ResolvedCartItem {
  productId: string;
  variantId: string;
  quantity: number;
  priceGhs: number;
  name: string;
  brand: PrismaBrand;
}

// The bag arrives from the browser, so none of it can be trusted: a negative
// or fractional quantity would otherwise lower the order total.
function isValidCartItem(item: CartItem): boolean {
  return (
    typeof item?.slug === "string" &&
    typeof item.size === "string" &&
    (item.colorName == null || typeof item.colorName === "string") &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0
  );
}

async function resolveCartItems(
  items: CartItem[],
): Promise<{ error?: string; resolvedItems?: ResolvedCartItem[] }> {
  if (!Array.isArray(items) || items.length > 50 || !items.every(isValidCartItem)) {
    return { error: "Something in your bag isn't valid. Remove it and add it again." };
  }

  const resolvedItems: ResolvedCartItem[] = [];

  for (const item of items) {
    const variant = await prisma.productVariant.findFirst({
      where: {
        size: item.size,
        colorName: item.colorName ?? "Default",
        product: { slug: item.slug, isActive: true },
      },
      include: { product: true },
    });

    if (!variant) {
      return {
        error: `${item.name} (${item.size}${item.colorName ? `, ${item.colorName}` : ""}) is no longer available.`,
      };
    }
    if (variant.quantity <= 0) {
      return { error: `${item.name} is sold out. Remove it from your bag to continue.` };
    }
    // The same size and colour listed twice must be checked against stock together.
    const earlier = resolvedItems.find((line) => line.variantId === variant.id);
    const quantity = item.quantity + (earlier?.quantity ?? 0);
    if (variant.quantity < quantity) {
      return {
        error: `Only ${variant.quantity} left of ${item.name} (${item.size}${item.colorName ? `, ${item.colorName}` : ""}).`,
      };
    }

    if (earlier) {
      earlier.quantity = quantity;
      continue;
    }

    resolvedItems.push({
      productId: variant.productId,
      variantId: variant.id,
      quantity: item.quantity,
      priceGhs: variant.priceGhs,
      name: variant.product.name,
      brand: variant.product.brand,
    });
  }

  return { resolvedItems };
}

export async function previewDiscountCode(
  code: string,
  items: CartItem[],
): Promise<{ error?: string; discountGhs?: number }> {
  const requestHeaders = await headers();
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Live-typed lookup with no account behind it — the endpoint an
  // attacker would script to brute-force valid codes. 8 tries/minute is
  // plenty for a real shopper mistyping a code, not for guessing one.
  if (isRateLimited(`discount-preview:${ip}`, 8, 60_000)) {
    return { error: "Too many attempts. Please wait a moment and try again." };
  }

  const { error, resolvedItems } = await resolveCartItems(items);
  if (error || !resolvedItems) return { error: error ?? "Your bag is empty." };

  const { error: discountError, discount } = await resolveDiscountCode(
    code,
    resolvedItems.map((item) => ({
      brand: item.brand,
      lineTotalGhs: item.priceGhs * item.quantity,
    })),
  );
  if (discountError || !discount) return { error: discountError };

  return { discountGhs: discount.discountGhs };
}

export async function createOrderAndInitiatePayment(input: CheckoutInput): Promise<{
  error?: string;
  authorizationUrl?: string;
  accessCode?: string;
  confirmationToken?: string;
  free?: boolean;
}> {
  if (input.items.length === 0) return { error: "Your bag is empty." };
  const fullName = String(input.fullName ?? "").trim();
  const email = normalizeEmail(String(input.email ?? ""));
  const address = String(input.address ?? "").trim();
  if (!fullName || fullName.length > 100) return { error: "Enter your full name." };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (!address || address.length > 500) return { error: "Enter your delivery address (up to 500 characters)." };
  if (!isValidPhone(input.phone)) return { error: "Enter a valid phone number." };
  if (input.paymentMethod !== "mobile_money" && input.paymentMethod !== "card") {
    return { error: "Choose how to pay." };
  }

  const requestHeaders = await headers();
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Each attempt also calls Paystack's initialize API, so nothing stopped
  // a script from flooding both the orders table and that API call
  // indefinitely. 10/minute is generous for a real shopper retrying a
  // failed payment, not for scripted abuse.
  if (isRateLimited(`create-order:${ip}`, 10, 60_000)) {
    return { error: "Too many attempts. Please wait a moment and try again." };
  }

  const region = await prisma.deliveryRegion.findUnique({
    where: { id: input.deliveryRegionId },
  });
  if (!region) return { error: "Please select a delivery region." };

  // Revalidate every cart item against real stock/price server-side —
  // never trust what the client cached, prices or availability may have
  // changed since it was added.
  const { error: itemsError, resolvedItems } = await resolveCartItems(
    input.items,
  );
  if (itemsError || !resolvedItems) {
    return { error: itemsError ?? "Your bag is empty." };
  }

  const subtotalGhs = resolvedItems.reduce(
    (sum, item) => sum + item.priceGhs * item.quantity,
    0,
  );

  let discountCodeId: string | undefined;
  let discountGhs = 0;
  if (input.discountCode) {
    const { error: discountError, discount } = await resolveDiscountCode(
      input.discountCode,
      resolvedItems.map((item) => ({
        brand: item.brand,
        lineTotalGhs: item.priceGhs * item.quantity,
      })),
    );
    if (discountError || !discount) {
      return { error: discountError ?? "Invalid discount code." };
    }
    discountCodeId = discount.discountCodeId;
    discountGhs = discount.discountGhs;
  }

  // Delivery fee is arranged directly with the courier, not charged
  // through the platform — shippingGhs stays 0.
  const totalGhs = subtotalGhs - discountGhs;

  // An existing customer row is left untouched here: knowing someone's email
  // must not be enough to change their name or phone. What was typed is
  // saved on the order itself (contactName/contactPhone below).
  let customer;
  try {
    customer =
      (await findCustomerByEmail(email)) ??
      (await prisma.customer.upsert({
        where: { email },
        update: {},
        create: { name: fullName, email, phone: input.phone },
      }));
  } catch {
    return { error: "Could not start your order. Please try again." };
  }

  // If they're checking out as the same logged-in customer this Customer
  // record belongs to, refresh their details and default address so next time's
  // checkout can be prefilled server-side (see checkout/page.tsx).
  const session = await auth.api.getSession({ headers: await headers() });
  if (session && customer.authUserId === session.user.id) {
    await prisma.customer.update({
      where: { id: customer.id },
      data: { name: fullName, phone: input.phone },
    });

    const existingDefault = await prisma.customerAddress.findFirst({
      where: { customerId: customer.id, isDefault: true },
    });
    if (existingDefault) {
      await prisma.customerAddress.update({
        where: { id: existingDefault.id },
        data: { deliveryRegionId: region.id, addressDetail: address },
      });
    } else {
      await prisma.customerAddress.create({
        data: {
          customerId: customer.id,
          deliveryRegionId: region.id,
          addressDetail: address,
          isDefault: true,
        },
      });
    }
  }

  // Random and unguessable — see the schema comment on confirmationToken.
  // The customer-facing "LUX-<number>" order number stays sequential and
  // human-friendly; it's just no longer what grants access to view an order.
  const confirmationToken = randomBytes(24).toString("hex");

  const order = await prisma.order.create({
    data: {
      customerId: customer.id,
      deliveryRegionId: region.id,
      deliveryAddress: address,
      contactName: fullName,
      contactPhone: input.phone,
      subtotalGhs,
      shippingGhs: 0,
      discountCodeId,
      discountGhs,
      totalGhs,
      confirmationToken,
      items: {
        create: resolvedItems.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
          priceGhs: item.priceGhs,
        })),
      },
      statusHistory: { create: { status: "PLACED" } },
    },
  });

  // A discount covering everything: there is nothing for Paystack to charge.
  if (totalGhs === 0 && discountGhs > 0) {
    if (!(await markOrderPaid(order.id, 0, { allOrNothing: true }))) {
      await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
      return { error: "That item or discount code has just run out. Check your bag and try again." };
    }
    return { confirmationToken, free: true };
  }

  const reference = `LUX-${order.orderNumber}`;
  // "token" deliberately isn't named "reference" — Paystack appends its own
  // ?reference= (and ?trxref=) on redirect, and reusing that name produced
  // a duplicate query-string key once before, which Next.js parses as an
  // array instead of a string and silently broke the order lookup.
  const callbackUrl = `${process.env.BETTER_AUTH_URL}/checkout/complete?token=${confirmationToken}`;

  const paystackResponse = await initializeTransaction({
    email,
    amountGhs: totalGhs,
    reference,
    callbackUrl,
    metadata: { orderId: order.id, orderNumber: order.orderNumber },
    channels: [input.paymentMethod],
  });

  if (!paystackResponse.status || !paystackResponse.data) {
    return { error: "Could not start payment. Please try again." };
  }

  await prisma.order.update({
    where: { id: order.id },
    data: { paystackReference: reference },
  });

  return {
    authorizationUrl: paystackResponse.data.authorization_url,
    accessCode: paystackResponse.data.access_code,
    confirmationToken,
  };
}
