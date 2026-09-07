/**
 * Better Auth configuration for the isolated Cloudflare migration path.
 * Maps Better Auth models to dedicated D1 auth tables without affecting Supabase Auth.
 */

import { betterAuth } from "better-auth";

const AUTH_BASE_PATH = "/api/cloudflare-auth";

export type CloudflareAuthOptions = {
  database?: Parameters<typeof betterAuth>[0]["database"];
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  requireEmailVerification: boolean;
  allowUserCreation: boolean;
  canCreateSession: (userId: string) => Promise<boolean>;
};

export function createCloudflareAuth({
  database,
  secret,
  baseURL,
  trustedOrigins,
  requireEmailVerification,
  allowUserCreation,
  canCreateSession,
}: CloudflareAuthOptions) {
  return betterAuth({
    appName: "AgeWinners",
    ...(database ? { database } : {}),
    secret,
    baseURL,
    basePath: AUTH_BASE_PATH,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification,
    },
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
        issuer: "issuer",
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
        enabled: false,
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
        },
      },
      session: {
        create: {
          before: async (session) => canCreateSession(session.userId),
        },
      },
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },
  });
}

export { AUTH_BASE_PATH };
