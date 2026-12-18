ALTER TABLE rental ADD COLUMN IF NOT EXISTS rental_subtotal integer NOT NULL DEFAULT 0;

UPDATE rental
SET rental_subtotal = daily_rate * CASE WHEN total_days BETWEEN 28 AND 31 THEN 30 ELSE total_days END
WHERE rental_subtotal = 0 AND daily_rate > 0;
