import { prisma } from "@luxe/database";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Rows saved before emails were lowercased may have capitals, so the match
// ignores case. A row that already belongs to an account wins.
export async function findCustomerByEmail(email: string) {
  const matches = await prisma.customer.findMany({
    // Prisma turns a case-insensitive match into ILIKE, where _ and % are wildcards.
    where: { email: { equals: email.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } },
    orderBy: { createdAt: "asc" },
  });
  return matches.find((c) => c.authUserId) ?? matches[0] ?? null;
}
