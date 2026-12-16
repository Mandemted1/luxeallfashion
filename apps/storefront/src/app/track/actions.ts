"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@luxe/database";
import { isRateLimited } from "@/lib/rate-limit";

export async function findOrder(
  _previous: { error?: string },
  form: FormData,
): Promise<{ error?: string }> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Order numbers are sequential, so guessing has to be slow.
  if (isRateLimited(`track-order:${ip}`, 8, 60_000)) {
    return { error: "Too many attempts. Please wait a moment and try again." };
  }

  // Accepts "LUX-12", "#LUX-12" or "12".
  const number = String(form.get("orderNumber") ?? "").trim().match(/^#?\s*(?:lux[-\s]?)?(\d{1,9})$/i)?.[1];
  const email = String(form.get("email") ?? "").trim();
  if (!number || !email) return { error: "Enter your order number and email." };

  const order = await prisma.order.findFirst({
    where: { orderNumber: Number(number), customer: { email: { equals: email, mode: "insensitive" } } },
    select: { confirmationToken: true },
  });
  if (!order?.confirmationToken) {
    // Same message whichever part was wrong.
    return { error: "We couldn't find an order with that number and email." };
  }

  redirect(`/track/order?token=${order.confirmationToken}`);
}
