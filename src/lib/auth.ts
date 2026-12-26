
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import { getLoginClientIdentifier } from "@/lib/client-ip";
import { prisma } from "@/lib/db";
import {
  verifyPassword,
  verifyPasswordAgainstDummy,
} from "@/lib/password";
import { loginSchema } from "@/validations/auth";
import {
  consumeLoginAttempt,
  getLoginThrottleDelayMs,
  resetEmailLoginAttempts,
} from "@/lib/rate-limit";

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,

  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60,
  },

  pages: {
    signIn: "/admin/login",
  },

  providers: [
    CredentialsProvider({
      name: "Administrator",

      credentials: {
        email: {
          label: "Email",
          type: "email",
        },
        password: {
          label: "Password",
          type: "password",
        },
      },

      async authorize(credentials, req) {
        try {
          const clientIdentifier = getLoginClientIdentifier(
            req.headers ?? {}
          );

          const trackingType =
            clientIdentifier === "shared-login-client"
              ? "shared"
              : "ip";

          const clientThrottleMs = await getLoginThrottleDelayMs(
            trackingType,
            clientIdentifier
          );

          // Apply client-level protection before input validation.
          const clientLimit = await consumeLoginAttempt(
            trackingType,
            clientIdentifier
          );

          if (!clientLimit.allowed) {
            await sleep(clientThrottleMs);
            console.log("[AUTH] Client rate limit exceeded");
            return null;
          }

          const parsed = loginSchema.safeParse(credentials);

          if (!parsed.success) {
            const rawPassword =
              typeof credentials?.password === "string"
                ? credentials.password
                : "invalid-password";
            await verifyPasswordAgainstDummy(rawPassword);
            await sleep(clientThrottleMs);
            return null;
          }

          const { email, password } = parsed.data;

          // Apply email-level protection.
          const emailLimit = await consumeLoginAttempt(
            "email",
            email
          );

          if (!emailLimit.allowed) {
            await verifyPasswordAgainstDummy(password);
            await sleep(clientThrottleMs);
            console.log("[AUTH] Email rate limit exceeded");
            return null;
          }

          const user = await prisma.user.findUnique({
            where: { email },
            select: {
              id: true,
              name: true,
              email: true,
              passwordHash: true,
              isActive: true,
            },
          });

          if (!user || !user.isActive) {
            await verifyPasswordAgainstDummy(password);
            await sleep(clientThrottleMs);
            return null;
          }

          const isPasswordValid = await verifyPassword(
            password,
            user.passwordHash
          );

          if (!isPasswordValid) {
            await sleep(clientThrottleMs);
            return null;
          }

          // Reset only the email counter on successful authentication.
          // Client/IP throttling is intentionally preserved.
          await resetEmailLoginAttempts(email);

          return {
            id: user.id,
            name: user.name,
            email: user.email,
          };
        } catch (error) {
          console.error(
            "[AUTH] Authentication failed:",
            error instanceof Error
              ? error.name
              : "Unknown error"
          );

          return null;
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }

      return session;
    },
  },

  debug: false,
};
