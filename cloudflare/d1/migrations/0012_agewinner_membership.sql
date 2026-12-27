-- AgeWinner uses completed days of AW membership. Keep any custom admin threshold.
-- Leave the independent 90-day activity and progress windows unchanged.
UPDATE aw_rules SET min_account_days=120 WHERE id=1 AND min_account_days=90;
