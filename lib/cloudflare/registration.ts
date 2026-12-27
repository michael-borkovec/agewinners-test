/**
 * Validate AW registration data and save it to the newly created D1 profile.
 * Shared by the Cloudflare authentication and profile endpoints.
 */
export function isAgeWithinAwRange(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const birthDate = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(birthDate.getTime()) ||
    birthDate.toISOString().slice(0, 10) !== value
  )
    return false;
  const today = new Date();
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  if (today.toISOString().slice(5, 10) < value.slice(5, 10)) age -= 1;
  return age >= 16 && age <= 116;
}

export type CloudflareRegistration = {
  referralSource?: string;
  dateOfBirth: string;
  referralSlug: string | null;
};

export async function saveCloudflareRegistration(
  db: D1Database,
  userId: string,
  registration: CloudflareRegistration,
) {
  const statements = [
    db
      .prepare(
        "UPDATE user_profiles SET date_of_birth=? WHERE user_id=? AND date_of_birth IS NULL",
      )
      .bind(registration.dateOfBirth, userId),
  ];
  if (registration.referralSlug) {
    statements.push(
      db
        .prepare(
          `
      INSERT OR IGNORE INTO referrals (id,referrer_user_id,referred_user_id,referral_slug,invite_source)
      SELECT ?1,c.user_id,?2,c.slug,?4 FROM referral_codes c
      JOIN user_profiles p ON p.user_id=c.user_id AND p.account_status='active'
      WHERE c.slug=?3 AND c.user_id<>?2
    `,
        )
        .bind(
          crypto.randomUUID(),
          userId,
          registration.referralSlug,
          registration.referralSource ?? "unknown",
        ),
    );
  }
  await db.batch(statements);
}
