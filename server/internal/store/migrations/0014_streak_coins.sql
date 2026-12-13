-- Награда за серию: на выбор родителя — бонусы или монеты.
-- streak_bonus переименовываем в streak_amount (сумма наград),
-- добавляем streak_currency: 'bonus' (по умолчанию) или 'coin'.
ALTER TABLE task_templates RENAME COLUMN streak_bonus TO streak_amount;
ALTER TABLE task_templates ADD COLUMN streak_currency TEXT NOT NULL DEFAULT 'bonus';