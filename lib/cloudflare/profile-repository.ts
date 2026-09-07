/**
 * D1 repository for the authenticated user's core AgeWinners profile.
 * Accepts only a trusted server-derived user ID and never client-supplied identity.
 */

export type CloudflareOwnProfile = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  city: string | null;
  country: string | null;
  role: string;
  accountStatus: string;
  superUser: boolean;
  isAiTestUser: boolean;
};

type OwnProfileRow = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  date_of_birth: string | null;
  gender: string | null;
  city: string | null;
  country: string | null;
  role: string;
  account_status: string;
  super_user: number;
  is_ai_test_user: number;
};

export async function findCloudflareOwnProfile(
  database: D1Database,
  trustedUserId: string,
): Promise<CloudflareOwnProfile | null> {
  const row = await database
    .prepare(
      `SELECT
        user_id,
        display_name,
        avatar_url,
        bio,
        date_of_birth,
        gender,
        city,
        country,
        role,
        account_status,
        super_user,
        is_ai_test_user
      FROM user_profiles
      WHERE user_id = ?
      LIMIT 1`,
    )
    .bind(trustedUserId)
    .first<OwnProfileRow>();

  if (!row) return null;

  return {
    userId: row.user_id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    dateOfBirth: row.date_of_birth,
    gender: row.gender,
    city: row.city,
    country: row.country,
    role: row.role,
    accountStatus: row.account_status,
    superUser: row.super_user === 1,
    isAiTestUser: row.is_ai_test_user === 1,
  };
}

export async function isCloudflareAccountActive(
  database: D1Database,
  trustedUserId: string,
): Promise<boolean> {
  const row = await database
    .prepare(
      `SELECT 1 AS allowed
      FROM user_profiles
      WHERE user_id = ? AND account_status = 'active'
      LIMIT 1`,
    )
    .bind(trustedUserId)
    .first<{ allowed: number }>();

  return row?.allowed === 1;
}
