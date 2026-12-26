
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { loginSchema } from "@/validations/auth";
import {
  consumeLoginAttempt,
  resetEmailLoginAttempts,
} from "@/lib/rate-limit";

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

      async authorize(credentials) {
        const result = loginSchema.safeParse(credentials);

        if (!result.success) {
          return null;
        }

        const { email, password } = result.data;

        try {
          // Reserve a login attempt before password verification.
          const rateLimit = await consumeLoginAttempt(
            "email",
            email
          );

          if (!rateLimit.allowed) {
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
            return null;
          }

          const isPasswordValid = await verifyPassword(
            password,
            user.passwordHash
          );

          if (!isPasswordValid) {
            return null;
          }

          // Reset the email counter after successful authentication.
          await resetEmailLoginAttempts(email);

          return {
            id: user.id,
            name: user.name,
            email: user.email,
          };
        } catch (error) {
          console.error(
            "Administrator authentication failed:",
            error instanceof Error ? error.name : "Unknown error"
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
