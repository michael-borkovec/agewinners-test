/**
 * D1 invariants for AgeWinners age guesses.
 * Keeps guess snapshots immutable and updates AW source aggregates atomically.
 */

CREATE INDEX IF NOT EXISTS idx_age_guesses_guesser_image
ON age_guesses (guesser_user_id, image_id);

CREATE TRIGGER IF NOT EXISTS aw_guess_validate_insert
BEFORE INSERT ON age_guesses
FOR EACH ROW
WHEN
  NEW.guessed_age < 16
  OR NEW.guessed_age > 116
  OR NEW.weight_at_guess < 0
  OR NEW.weight_at_guess > 1
  OR NEW.is_anonymous NOT IN (0, 1)
  OR NOT EXISTS (
    SELECT 1
    FROM user_profiles profile
    WHERE profile.user_id = NEW.guesser_user_id
      AND profile.account_status = 'active'
  )
BEGIN
  SELECT RAISE(ABORT, 'aw_guess_invalid');
END;

CREATE TRIGGER IF NOT EXISTS aw_guess_prevent_duplicate
BEFORE INSERT ON age_guesses
FOR EACH ROW
WHEN
  COALESCE((
    SELECT profile.super_user
    FROM user_profiles profile
    WHERE profile.user_id = NEW.guesser_user_id
  ), 0) <> 1
  AND EXISTS (
    SELECT 1
    FROM age_guesses existing
    WHERE existing.guesser_user_id = NEW.guesser_user_id
      AND existing.image_id = NEW.image_id
  )
BEGIN
  SELECT RAISE(ABORT, 'aw_guess_duplicate');
END;

CREATE TRIGGER IF NOT EXISTS aw_guess_keep_snapshot_immutable
BEFORE UPDATE ON age_guesses
FOR EACH ROW
WHEN
  NEW.image_id IS NOT OLD.image_id
  OR NEW.guesser_user_id IS NOT OLD.guesser_user_id
  OR NEW.guessed_age IS NOT OLD.guessed_age
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.weight_at_guess IS NOT OLD.weight_at_guess
  OR (
    NEW.is_anonymous IS NOT OLD.is_anonymous
    AND NOT (OLD.is_anonymous = 1 AND NEW.is_anonymous = 0)
  )
BEGIN
  SELECT RAISE(ABORT, 'aw_guess_snapshot_immutable');
END;

CREATE TRIGGER IF NOT EXISTS aw_guess_recompute_after_insert
AFTER INSERT ON age_guesses
FOR EACH ROW
BEGIN
  UPDATE user_profiles
  SET
    aw_guesses_count = COALESCE(aw_guesses_count, 0) + 1,
    aw_accuracy_sum = COALESCE(aw_accuracy_sum, 0) + COALESCE((
      SELECT MAX(
        0.0,
        MIN(
          100.0,
          100.0 * (
            1.0
            - ABS(NEW.guessed_age - image.real_age_years) * 1.0
              / NULLIF(MAX(image.real_age_years - 16, 116 - image.real_age_years), 0)
          )
        )
      )
      FROM images image
      WHERE image.id = NEW.image_id
    ), 0),
    updated_at = CURRENT_TIMESTAMP
  WHERE user_id = NEW.guesser_user_id;

  UPDATE images
  SET
    guesses_count = (
      SELECT COUNT(*)
      FROM age_guesses guess
      WHERE guess.image_id = NEW.image_id
    ),
    avg_guessed_age = (
      SELECT AVG(guess.guessed_age)
      FROM age_guesses guess
      WHERE guess.image_id = NEW.image_id
    ),
    aw_age_image = (
      SELECT MAX(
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
            / NULLIF(SUM(guess.weight_at_guess), 0)
          ) * MAX(image.real_age_years - 16, 116 - image.real_age_years)
        )
      )
      FROM age_guesses guess
      JOIN images image ON image.id = guess.image_id
      WHERE guess.image_id = NEW.image_id
      HAVING SUM(guess.weight_at_guess) > 0
    ),
    updated_at = CURRENT_TIMESTAMP
  WHERE id = NEW.image_id;
END;

CREATE TRIGGER IF NOT EXISTS aw_guess_recompute_after_delete
AFTER DELETE ON age_guesses
FOR EACH ROW
BEGIN
  UPDATE user_profiles
  SET
    aw_guesses_count = (
      SELECT COUNT(*)
      FROM age_guesses guess
      WHERE guess.guesser_user_id = OLD.guesser_user_id
    ),
    aw_accuracy_sum = COALESCE((
      SELECT SUM(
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
      )
      FROM age_guesses guess
      JOIN images image ON image.id = guess.image_id
      WHERE guess.guesser_user_id = OLD.guesser_user_id
        AND image.real_age_years BETWEEN 16 AND 116
    ), 0),
    updated_at = CURRENT_TIMESTAMP
  WHERE user_id = OLD.guesser_user_id;

  UPDATE images
  SET
    guesses_count = (
      SELECT COUNT(*)
      FROM age_guesses guess
      WHERE guess.image_id = OLD.image_id
    ),
    avg_guessed_age = (
      SELECT AVG(guess.guessed_age)
      FROM age_guesses guess
      WHERE guess.image_id = OLD.image_id
    ),
    aw_age_image = (
      SELECT MAX(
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
            / NULLIF(SUM(guess.weight_at_guess), 0)
          ) * MAX(image.real_age_years - 16, 116 - image.real_age_years)
        )
      )
      FROM age_guesses guess
      JOIN images image ON image.id = guess.image_id
      WHERE guess.image_id = OLD.image_id
      HAVING SUM(guess.weight_at_guess) > 0
    ),
    updated_at = CURRENT_TIMESTAMP
  WHERE id = OLD.image_id;
END;
