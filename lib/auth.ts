import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Google from "next-auth/providers/google";
import GitHub from "next-auth/providers/github";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import { prisma } from "@/lib/db";
import { DEFAULT_TIMEZONE } from "@/lib/time";

const googleId = process.env.AUTH_GOOGLE_ID || process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.AUTH_GOOGLE_SECRET || process.env.GOOGLE_CLIENT_SECRET;
const githubId = process.env.AUTH_GITHUB_ID || process.env.GITHUB_CLIENT_ID;
const githubSecret = process.env.AUTH_GITHUB_SECRET || process.env.GITHUB_CLIENT_SECRET;

function googleProvider(): Provider | null {
  if (!googleId || !googleSecret) return null;
  return Google({
    clientId: googleId,
    clientSecret: googleSecret,
    allowDangerousEmailAccountLinking: false,
  });
}

function githubProvider(): Provider | null {
  if (!githubId || !githubSecret) return null;
  return GitHub({
    clientId: githubId,
    clientSecret: githubSecret,
    allowDangerousEmailAccountLinking: false,
  });
}

/** Demo credentials login: enabled when no OAuth provider is configured, unless explicitly disabled. */
function demoLoginEnabled(): boolean {
  if (process.env.ENABLE_DEMO_LOGIN === "false") return false;
  if (process.env.ENABLE_DEMO_LOGIN === "true") return true;
  return !googleId && !githubId;
}

function demoCredentialsProvider(): Provider | null {
  if (!demoLoginEnabled()) return null;
  return Credentials({
    id: "demo",
    name: "Demo login",
    credentials: { email: { label: "Email", type: "email" } },
    async authorize(credentials) {
      const email = String(credentials?.email ?? "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
      const name = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      const user = await prisma.user.upsert({
        where: { email },
        update: {},
        create: { email, name, timezone: DEFAULT_TIMEZONE },
      });
      return { id: user.id, email: user.email, name: user.name, image: user.image ?? null };
    },
  });
}

export const enabledProviders = {
  google: () => Boolean(googleProvider()),
  github: () => Boolean(githubProvider()),
  demo: demoLoginEnabled,
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [googleProvider(), githubProvider(), demoCredentialsProvider()].filter(
    (p): p is Provider => p !== null,
  ),
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    async session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
  trustHost: true,
});
