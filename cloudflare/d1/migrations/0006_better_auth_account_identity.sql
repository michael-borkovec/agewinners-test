/**
 * Move existing Better Auth accounts to provider-scoped identity.
 * Create the replacement key first so duplicate identities stop the migration.
 * Apply before deploying the upgraded Better Auth Worker.
 */
CREATE UNIQUE INDEX auth_accounts_provider_account_id_uidx
  ON auth_accounts (provider_id, account_id);

DROP INDEX IF EXISTS auth_accounts_issuer_account_id_uidx;
ALTER TABLE auth_accounts DROP COLUMN issuer;
