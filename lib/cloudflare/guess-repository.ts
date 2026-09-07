/**
 * D1 repository for transactional AgeWinners age-guess writes.
 * Enforces current content visibility and derives identity from trusted server input.
 */

const MIN_AGE = 16;
const MAX_AGE = 116;

export type CloudflareAgeGuessInput = {
  trustedUserId: string;
  imageId: number;
  guessedAge: number;
  isAnonymous?: boolean;
};

export type CloudflareAgeGuess = {
  id: number;
  imageId: number;
  guessedAge: number;
  weightAtGuess: number;
  isAnonymous: boolean;
  createdAt: string;
};

type GuessRow = {
  id: number;
  image_id: number;
  guessed_age: number;
  weight_at_guess: number;
  is_anonymous: number;
  created_at: string;
};

export class CloudflareGuessError extends Error {
  constructor(
    public readonly code:
      | "invalid_input"
      | "not_accessible"
      | "duplicate"
      | "invalid_state",
    message: string,
  ) {
    super(message);
    this.name = "CloudflareGuessError";
  }
}

function normalizePositiveInteger(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const normalized = Math.trunc(value);
  return normalized > 0 ? normalized : null;
}

function normalizeGuessedAge(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(MIN_AGE, Math.min(MAX_AGE, Math.trunc(value)));
}

function mapGuessError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("aw_guess_duplicate")) {
    throw new CloudflareGuessError("duplicate", "Tuto fotku už máš odtipovanou.");
  }
  if (message.includes("aw_guess_invalid")) {
    throw new CloudflareGuessError("invalid_state", "Tip není možné bezpečně uložit.");
  }
  throw error;
}

export async function createCloudflareAgeGuess(
  database: D1Database,
  input: CloudflareAgeGuessInput,
): Promise<CloudflareAgeGuess> {
  const imageId = normalizePositiveInteger(input.imageId);
  const guessedAge = normalizeGuessedAge(input.guessedAge);
  if (!input.trustedUserId || imageId === null || guessedAge === null) {
    throw new CloudflareGuessError("invalid_input", "Tipovaný věk nebo fotografie nejsou platné.");
  }

  const explicitAnonymous =
    typeof input.isAnonymous === "boolean" ? (input.isAnonymous ? 1 : 0) : null;

  try {
    const row = await database
      .prepare(
        `INSERT INTO age_guesses (
          image_id,
          guesser_user_id,
          guessed_age,
          created_at,
          weight_at_guess,
          is_anonymous
        )
        SELECT
          image.id,
          profile.user_id,
          ?,
          CURRENT_TIMESTAMP,
          MAX(
            0.0,
            MIN(
              1.0,
              ((5.0 * 60.0) + COALESCE(profile.aw_accuracy_sum, 0.0))
                / (5.0 + COALESCE(profile.aw_guesses_count, 0))
                / 100.0
            )
          ),
          COALESCE(?, profile.anonymous_guesses_default, 0)
        FROM user_profiles profile
        JOIN images image ON image.id = ?
        WHERE profile.user_id = ?
          AND profile.account_status = 'active'
          AND image.uploader_user_id <> profile.user_id
          AND image.real_age_years BETWEEN 16 AND 116
          AND COALESCE(image.hidden_by_suspension, 0) = 0
          AND COALESCE(image.hidden_by_admin, 0) = 0
          AND NOT EXISTS (
            SELECT 1
            FROM blocked_users block
            WHERE (block.blocker_user_id = profile.user_id AND block.blocked_user_id = image.uploader_user_id)
               OR (block.blocked_user_id = profile.user_id AND block.blocker_user_id = image.uploader_user_id)
          )
          AND EXISTS (
            SELECT 1
            FROM post_images post_image
            JOIN posts post ON post.id = post_image.post_id
            JOIN user_profiles author ON author.user_id = post.author_user_id
            WHERE post_image.image_id = image.id
              AND post.author_user_id <> profile.user_id
              AND COALESCE(post.hidden_by_suspension, 0) = 0
              AND author.account_status = 'active'
              AND (
                profile.super_user = 1
                OR profile.role IN ('moderator', 'admin')
                OR (
                  (
                    image.visibility = 'everyone'
                    OR (
                      image.visibility = 'contacts'
                      AND EXISTS (
                        SELECT 1
                        FROM connections contact
                        WHERE contact.status = 'accepted'
                          AND (
                            (contact.user_id_a = profile.user_id AND contact.user_id_b = image.uploader_user_id)
                            OR (contact.user_id_b = profile.user_id AND contact.user_id_a = image.uploader_user_id)
                          )
                      )
                    )
                  )
                  AND (
                    post.visibility = 'everyone'
                    OR (
                      post.visibility = 'contacts'
                      AND EXISTS (
                        SELECT 1
                        FROM connections contact
                        WHERE contact.status = 'accepted'
                          AND (
                            (contact.user_id_a = profile.user_id AND contact.user_id_b = post.author_user_id)
                            OR (contact.user_id_b = profile.user_id AND contact.user_id_a = post.author_user_id)
                          )
                      )
                    )
                  )
                  AND (
                    NOT EXISTS (
                      SELECT 1
                      FROM post_albums membership
                      JOIN albums album ON album.id = membership.album_id
                      WHERE membership.post_id = post.id
                        AND NOT (
                          album.visibility = 'everyone'
                          OR (
                            album.visibility = 'contacts'
                            AND EXISTS (
                              SELECT 1
                              FROM connections contact
                              WHERE contact.status = 'accepted'
                                AND (
                                  (contact.user_id_a = profile.user_id AND contact.user_id_b = album.owner_user_id)
                                  OR (contact.user_id_b = profile.user_id AND contact.user_id_a = album.owner_user_id)
                              )
                            )
                          )
                        )
                    )
                  )
                )
              )
            LIMIT 1
          )
        RETURNING id, image_id, guessed_age, weight_at_guess, is_anonymous, created_at`,
      )
      .bind(guessedAge, explicitAnonymous, imageId, input.trustedUserId)
      .first<GuessRow>();

    if (!row) {
      throw new CloudflareGuessError(
        "not_accessible",
        "Fotografie není dostupná pro tipování.",
      );
    }

    return {
      id: row.id,
      imageId: row.image_id,
      guessedAge: row.guessed_age,
      weightAtGuess: row.weight_at_guess,
      isAnonymous: row.is_anonymous === 1,
      createdAt: row.created_at,
    };
  } catch (error) {
    if (error instanceof CloudflareGuessError) throw error;
    return mapGuessError(error);
  }
}
