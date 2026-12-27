/**
 * Better Auth configuration for the isolated Cloudflare migration path.
 * Maps Better Auth models to dedicated D1 auth tables without affecting Supabase Auth.
 */

import { betterAuth } from "better-auth";
import { magicLink } from "better-auth/plugins";

const AUTH_BASE_PATH = "/api/cloudflare-auth";

export type CloudflareAuthOptions = {
  database?: Parameters<typeof betterAuth>[0]["database"];
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  requireEmailVerification: boolean;
  allowUserCreation: boolean;
  canCreateSession: (userId: string) => Promise<boolean>;
  onUserCreated?: (userId: string) => Promise<void>;
  sendVerificationEmail?: (input: { email: string; url: string }) => Promise<void>;
  sendResetPassword?: (input: { email: string; url: string }) => Promise<void>;
  sendMagicLink?: (input: { email: string; url: string }) => Promise<void>;
  socialProviders?: {
    google?: { clientId: string; clientSecret: string };
    microsoft?: { clientId: string; clientSecret: string };
  };
};

export function createCloudflareAuth({
  database,
  secret,
  baseURL,
  trustedOrigins,
  requireEmailVerification,
  allowUserCreation,
  canCreateSession,
  onUserCreated,
  sendVerificationEmail,
  sendResetPassword,
  sendMagicLink,
  socialProviders,
}: CloudflareAuthOptions) {
  return betterAuth({
    appName: "AgeWinners",
    ...(database ? { database } : {}),
    secret,
    baseURL,
    basePath: AUTH_BASE_PATH,
    trustedOrigins,
    onAPIError: {
      errorURL: `${baseURL}/login`,
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification,
      sendResetPassword: sendResetPassword
        ? async ({ user, url }) => sendResetPassword({ email: user.email, url })
        : undefined,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
    },
    ...(sendVerificationEmail
      ? {
          emailVerification: {
            sendVerificationEmail: async ({ user, url }) => sendVerificationEmail({ email: user.email, url }),
            sendOnSignUp: true,
            sendOnSignIn: true,
            autoSignInAfterVerification: true,
            expiresIn: 60 * 60,
          },
        }
      : {}),
    ...(socialProviders ? { socialProviders } : {}),
    ...(sendMagicLink
      ? {
          plugins: [
            magicLink({
              disableSignUp: true,
              storeToken: "hashed",
              expiresIn: 10 * 60,
              sendMagicLink: async ({ email, url }) => sendMagicLink({ email, url }),
            }),
          ],
        }
      : {}),
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "auth_rate_limits",
      fields: {
        key: "key",
        count: "count",
        lastRequest: "last_request",
      },
    },
    user: {
      modelName: "auth_users",
      fields: {
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      additionalFields: {
        legacySupabaseId: {
          type: "string",
          required: false,
          input: false,
          unique: true,
          fieldName: "legacy_supabase_id",
        },
        mustResetPassword: {
          type: "boolean",
          required: true,
          input: false,
          defaultValue: false,
          fieldName: "must_reset_password",
        },
      },
    },
    session: {
      modelName: "auth_sessions",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        userId: "user_id",
      },
    },
    account: {
      modelName: "auth_accounts",
      fields: {
        accountId: "account_id",
        providerId: "provider_id",
        userId: "user_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      accountLinking: {
        // Google and Microsoft may attach only to an existing account with the
        // same verified email address. Different email addresses stay blocked.
        enabled: true,
        trustedProviders: ["google", "microsoft"],
        allowDifferentEmails: false,
      },
    },
    verification: {
      modelName: "auth_verifications",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      storeIdentifier: "hashed",
    },
    databaseHooks: {
      user: {
        create: {
          before: async () => allowUserCreation,
          after: onUserCreated ? async (user) => onUserCreated(user.id) : undefined,
        },
      },
      session: {
        create: {
          before: async (session) => canCreateSession(session.userId),
        },
      },
    },
    advanced: {
      // Validate the migrated D1 schema in the release gate, not on every request.
      database: { validateSchema: false },
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },
  });
}

export { AUTH_BASE_PATH };
