INSERT INTO islands (key, name, theme, slot_count, sort_order, unlocked) VALUES
    ('ice', 'Ледяной остров', 'ice', 16, 2, 0);

INSERT INTO catalog_items (island_id, name, price, kind) VALUES
    ((SELECT id FROM islands WHERE key = 'ice'), 'Снеговик', 60, 'snowman'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Пингвин', 90, 'penguin'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Морж', 120, 'walrus'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Ледяная хижина', 160, 'icehut');