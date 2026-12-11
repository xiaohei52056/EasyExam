-- EasyExam Day 1 migration
-- 1. Add exam.paper_snapshot to freeze paper content when an exam is published.
-- 2. Backfill existing PUBLISHED/CLOSED exams so Day 2 can use a stable snapshot.

USE easyexam;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam'
    AND column_name = 'paper_snapshot'
);

SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE exam ADD COLUMN paper_snapshot JSON NULL COMMENT ''发布时冻结的试卷题目与分值快照'' AFTER description',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE exam e
JOIN (
  SELECT
    pq.paper_id,
    JSON_ARRAYAGG(
      JSON_OBJECT(
        'questionId', q.id,
        'type', q.type,
        'content', q.content,
        'options', q.options,
        'answer', q.answer,
        'analysis', q.analysis,
        'difficulty', q.difficulty,
        'score', pq.score,
        'sortOrder', pq.sort_order
      )
    ) AS snapshot
  FROM paper_question pq
  JOIN question q ON q.id = pq.question_id
  GROUP BY pq.paper_id
) s ON s.paper_id = e.paper_id
SET e.paper_snapshot = s.snapshot
WHERE e.paper_snapshot IS NULL
  AND e.status IN ('PUBLISHED', 'CLOSED');
