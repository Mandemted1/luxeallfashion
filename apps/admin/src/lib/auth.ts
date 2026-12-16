import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@luxe/database";
import { ADMIN_EMAIL_FROM, resend } from "@/lib/resend";

// Fully separate from the storefront's Better-Auth instance (apps/storefront)
// — different secret, different cookie, different tables (prefixed Admin*
// below) — an admin session must never be valid on the storefront, or vice
// versa, even though both share the same database.
//
// No public sign-up: accounts are only created by accepting an AdminInvite
// (packages/database schema), which is our own logic sitting on top of
// this, not a Better-Auth primitive.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: [
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
    ...(process.env.NODE_ENV !== "production"
      ? ["http://localhost:3000", "http://localhost:3001"]
      : []),
  ],
  // Accounts are only made by accepting an invite, never by calling this directly.
  disabledPaths: ["/sign-up/email"],
  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url }) => {
      await resend.emails.send({
        from: ADMIN_EMAIL_FROM,
        to: user.email,
        subject: "Reset your password — Luxe All Fashion Admin",
        html: `
          <p>Hi ${user.name},</p>
          <p>Click below to set a new password for your Luxe All Fashion Admin account.</p>
          <p><a href="${url}">Reset my password</a></p>
          <p>If you didn't request this, you can ignore this email — your password won't change.</p>
        `,
      });
    },
  },
  user: {
    modelName: "AdminAuthUser",
  },
  session: {
    modelName: "AdminAuthSession",
  },
  account: {
    modelName: "AdminAuthAccount",
  },
  verification: {
    modelName: "AdminAuthVerification",
  },
  // Default rate-limit storage is in-memory, which doesn't share state
  // across serverless instances — on Vercel each cold-started instance
  // keeps its own independent counter, so the real brute-force
  // protection on login is weaker than the configured window/max
  // suggests. Database-backed storage shares state across every
  // instance, using the same Postgres database everything else here
  // already runs on — no new infrastructure needed.
  rateLimit: {
    storage: "database",
    modelName: "AdminRateLimit",
  },
  // Must be last — lets server actions (not just route handlers) set the
  // session cookie correctly. See Better-Auth's Next.js integration docs.
  plugins: [nextCookies()],
});