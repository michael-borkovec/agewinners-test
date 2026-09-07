/**
 * Read-only structural checks for the local AgeWinners D1 schema.
 * Safe to run repeatedly after regenerating a clean local database.
 */

SELECT 'auth_users' AS table_name, COUNT(*) AS row_count FROM auth_users;
SELECT 'user_profiles' AS table_name, COUNT(*) AS row_count FROM user_profiles;
SELECT 'user_profile_personal' AS table_name, COUNT(*) AS row_count FROM user_profile_personal;
SELECT 'user_profile_contacts' AS table_name, COUNT(*) AS row_count FROM user_profile_contacts;
SELECT 'user_profile_preferences' AS table_name, COUNT(*) AS row_count FROM user_profile_preferences;
SELECT 'posts' AS table_name, COUNT(*) AS row_count FROM posts;
SELECT 'images' AS table_name, COUNT(*) AS row_count FROM images;
SELECT 'age_guesses' AS table_name, COUNT(*) AS row_count FROM age_guesses;
SELECT 'comments' AS table_name, COUNT(*) AS row_count FROM comments;
SELECT 'messages' AS table_name, COUNT(*) AS row_count FROM messages;

WITH expected AS (
  SELECT
    guess.guesser_user_id AS user_id,
    COUNT(*) AS guesses_count,
    SUM(
      MAX(
        0.0,
        MIN(
          100.0,
          100.0 * (
            1.0
            - ABS(guess.guessed_age - image.real_age_years) * 1.0
              / NULLIF(MAX(image.real_age_years - 16, 116 - image.real_age_years), 0)
          )
        )
      )
    ) AS accuracy_sum
  FROM age_guesses guess
  JOIN images image ON image.id = guess.image_id
  WHERE image.real_age_years BETWEEN 16 AND 116
  GROUP BY guess.guesser_user_id
)
SELECT
  'profile_guess_aggregate_mismatches' AS check_name,
  COUNT(*) AS mismatch_count
FROM user_profiles profile
LEFT JOIN expected ON expected.user_id = profile.user_id
WHERE profile.aw_guesses_count <> COALESCE(expected.guesses_count, 0)
   OR ABS(profile.aw_accuracy_sum - COALESCE(expected.accuracy_sum, 0)) > 0.000001;

WITH expected AS (
  SELECT
    image.id AS image_id,
    COUNT(guess.id) AS guesses_count,
    AVG(guess.guessed_age) AS avg_guessed_age,
    CASE
      WHEN SUM(guess.weight_at_guess) > 0 THEN MAX(
        16.0,
        MIN(
          116.0,
          image.real_age_years
          + (
            SUM(
              ((guess.guessed_age - image.real_age_years) * 1.0
                / NULLIF(MAX(image.real_age_years - 16, 116 - image.real_age_years), 0))
              * guess.weight_at_guess
            )
            / SUM(guess.weight_at_guess)
          ) * MAX(image.real_age_years - 16, 116 - image.real_age_years)
        )
      )
      ELSE NULL
    END AS aw_age_image
  FROM images image
  LEFT JOIN age_guesses guess ON guess.image_id = image.id
  GROUP BY image.id
)
SELECT
  'image_guess_aggregate_mismatches' AS check_name,
  COUNT(*) AS mismatch_count
FROM images image
JOIN expected ON expected.image_id = image.id
WHERE image.guesses_count <> expected.guesses_count
   OR (image.avg_guessed_age IS NULL) <> (expected.avg_guessed_age IS NULL)
   OR (
     image.avg_guessed_age IS NOT NULL
     AND expected.avg_guessed_age IS NOT NULL
     AND ABS(image.avg_guessed_age - expected.avg_guessed_age) > 0.000001
   )
   OR (image.aw_age_image IS NULL) <> (expected.aw_age_image IS NULL)
   OR (
     image.aw_age_image IS NOT NULL
     AND expected.aw_age_image IS NOT NULL
     AND ABS(image.aw_age_image - expected.aw_age_image) > 0.000001
   );
