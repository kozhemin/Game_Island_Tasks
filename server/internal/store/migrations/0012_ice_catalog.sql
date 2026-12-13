-- Расширенный каталог Ледяного острова (поверх изначальных 4 предметов).
INSERT INTO catalog_items (island_id, name, price, kind) VALUES
    ((SELECT id FROM islands WHERE key = 'ice'), 'Сугроб', 10, 'snowdrift'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Заснеженный куст', 25, 'snowbush'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Заснеженная ёлка', 40, 'snowtree'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Костёр', 80, 'campfire'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Белый медвежонок', 130, 'polarbear'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Каток', 150, 'rink'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Полярная сова', 160, 'owl'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Снежная гора', 250, 'snowmountain'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Снежный человек Йети', 350, 'yeti'),
    ((SELECT id FROM islands WHERE key = 'ice'), 'Ледяной дворец', 800, 'icepalace');