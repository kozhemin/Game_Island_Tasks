-- Бонус за серию выполнения задания: N дней подряд -> M бонусов.
-- streak_days: 0 — выключено, 1..7 — порог серии.
-- streak_bonus: количество бонусов за серию.
-- streak_awarded_through: дата окончания последней выданной серии (после выдачи серия начинается заново).
ALTER TABLE task_templates ADD COLUMN streak_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE task_templates ADD COLUMN streak_bonus INTEGER NOT NULL DEFAULT 0;
ALTER TABLE task_templates ADD COLUMN streak_awarded_through TEXT NOT NULL DEFAULT '';