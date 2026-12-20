-- Refresh tipster accuracy after an owner corrects the actual age in a photo.
-- Historical guess weights and snapshots remain immutable.
CREATE TRIGGER aw_guess_recompute_after_photo_age_change
AFTER UPDATE OF real_age_years ON images
WHEN NEW.real_age_years IS NOT OLD.real_age_years
BEGIN
  UPDATE user_profiles
  SET aw_accuracy_sum = COALESCE((
    SELECT SUM(MAX(0.0, MIN(100.0, 100.0 * (
      1.0 - ABS(guess.guessed_age - image.real_age_years) * 1.0
      / NULLIF(MAX(image.real_age_years - 16, 116 - image.real_age_years), 0)
    ))))
    FROM age_guesses guess
    JOIN images image ON image.id = guess.image_id
    WHERE guess.guesser_user_id = user_profiles.user_id
      AND image.real_age_years BETWEEN 16 AND 116
  ), 0),
  updated_at = CURRENT_TIMESTAMP
  WHERE user_id IN (SELECT guesser_user_id FROM age_guesses WHERE image_id = NEW.id);
END;
