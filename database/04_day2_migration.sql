-- EasyExam Day 2 migration
-- Add explicit wrong/unanswered counters so every submitted record stores the
-- same numbers that are returned by the result API.

USE easyexam;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'wrong_count'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE exam_record ADD COLUMN wrong_count INT NOT NULL DEFAULT 0 COMMENT ''错误题数'' AFTER correct_count',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'unanswered_count'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE exam_record ADD COLUMN unanswered_count INT NOT NULL DEFAULT 0 COMMENT ''未答题数'' AFTER wrong_count',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Backfill only records created before the counters existed. A submitted record
-- with no stored answer rows is treated as fully unanswered by the application.
UPDATE exam_record
SET unanswered_count = 0,
    wrong_count = GREATEST(question_count - correct_count, 0)
WHERE status IN ('SUBMITTED', 'TIMEOUT_SUBMITTED')
  AND wrong_count = 0
  AND unanswered_count = 0;
