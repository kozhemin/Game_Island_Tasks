UPDATE task_templates SET title = 'Умылся и почистил зубы', reward = 5, days = '1,2,3,4,5,6,7', sort_order = 2 WHERE id = 1;

UPDATE task_templates SET enabled = 0, sort_order = 6 WHERE id = 2;

UPDATE task_templates SET title = 'Позавтракал и убрал за собой', reward = 5, days = '1,2,3,4,5,6,7', sort_order = 3 WHERE id = 3;

UPDATE task_templates SET title = 'Сам собрался в школу', reward = 5, days = '1,2,3,4,5', sort_order = 5 WHERE id = 4;

INSERT INTO task_templates (title, reward, days, sort_order) VALUES
    ('Сухая ночь', 10, '1,2,3,4,5,6,7', 1),
    ('Заправил постель', 5, '1,2,3,4,5,6,7', 4);

DELETE FROM daily_tasks
WHERE status = 'new'
  AND task_date = date('now', '+3 hours')
  AND template_id IN (1, 2, 3, 4);