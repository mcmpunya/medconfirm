import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe subset of the Auth.js config (no Prisma, no Node crypto).
 * Used by middleware.ts for route protection.
 */

export const PROTECTED_PATHS = ["/", "/medications", "/caregiver", "/settings/keys"];

export const authConfig = {
  pages: {
    signIn: "/login",
  },
  session: { strategy: "jwt" },
  callbacks: {
    authorized({ request, auth }) {
      const path = new URL(request.url).pathname;
      const isProtected = PROTECTED_PATHS.some((p) =>
        p === "/" ? path === "/" : path.startsWith(p),
      );
      const isLoginPage = path === "/login";
      if (isProtected && !auth?.user) {
        return false; // redirect to pages.signIn
      }
      if (isLoginPage && auth?.user) {
        return Response.redirect(new URL("/", request.nextUrl));
      }
      return true;
    },
  },
  providers: [], // populated in lib/auth.ts (Node runtime)
} satisfies NextAuthConfig;
