-- Store account-level guidance settings without modifying guesses or AW calculations.
ALTER TABLE user_profiles ADD COLUMN introductory_guess_mode INTEGER NOT NULL DEFAULT 1 CHECK (introductory_guess_mode IN (0, 1));
ALTER TABLE user_profiles ADD COLUMN introductory_guess_answered INTEGER NOT NULL DEFAULT 0 CHECK (introductory_guess_answered >= 0);

-- Existing users see the next milestone after rollout. New accounts start at zero.
UPDATE user_profiles
SET introductory_guess_answered = CAST(COALESCE(aw_guesses_count, 0) / 30 AS INTEGER) * 30;
