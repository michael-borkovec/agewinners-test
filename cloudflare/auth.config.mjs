/**
 * Schema-only Better Auth configuration used by the pinned CLI generator.
 * It uses an in-memory database only to introspect the exact D1 model mapping.
 */

import { DatabaseSync } from "node:sqlite";
import { createCloudflareAuth } from "../lib/cloudflare/auth.ts";

const schemaDatabase = new DatabaseSync(":memory:");

export const auth = createCloudflareAuth({
  database: schemaDatabase,
  secret: "schema-generation-only-secret-32-chars",
  baseURL: "http://localhost:3001",
  trustedOrigins: ["http://localhost:3001"],
  requireEmailVerification: false,
  allowUserCreation: false,
  canCreateSession: async () => true,
});
