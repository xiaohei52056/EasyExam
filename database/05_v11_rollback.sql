-- ============================================================
-- 考易通 EasyExam V1.1 / A1-1 回滚脚本（仅应急手工执行）
-- 文件：database/05_v11_rollback.sql
--
-- 警告：
--   1) 执行回滚前必须先完整备份目标数据库（mysqldump）。
--   2) 本脚本只删除 05_v11_question_types_and_grading.sql 新增的表、索引与列，
--      不会删除/修改 V1.0 既有列与既有业务数据。
--   3) 一旦数据库已产生 V1.1 新题型配置、人工阅卷、附件或发布状态数据，
--      直接回滚会丢失这些新数据，必须先导出留存后再确认执行。
--   4) 不写死 USE 数据库，请在目标库上显式执行。
--   5) 本脚本可重复执行（幂等）：先检查表/索引/列是否存在。
-- ============================================================

SET NAMES utf8mb4;

-- ------------------------------------------------------------
-- 1. 先删除新增的两张附件相关表（注意外键顺序：先子表后主表）
--    仅删除 05 新建的表，绝不触碰原 9 张业务表。
-- ------------------------------------------------------------
DROP TABLE IF EXISTS `answer_attachment`;
DROP TABLE IF EXISTS `file_object`;

-- ------------------------------------------------------------
-- 2. 删除新增索引
-- ------------------------------------------------------------
SET @index_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND index_name = 'idx_answer_record_grading'
);
SET @ddl = IF(
  @index_exists > 0,
  'ALTER TABLE `answer_record` DROP INDEX `idx_answer_record_grading`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @index_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND index_name = 'idx_exam_record_grading'
);
SET @ddl = IF(
  @index_exists > 0,
  'ALTER TABLE `exam_record` DROP INDEX `idx_exam_record_grading`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @index_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND index_name = 'idx_exam_record_release'
);
SET @ddl = IF(
  @index_exists > 0,
  'ALTER TABLE `exam_record` DROP INDEX `idx_exam_record_release`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 3. 删除 answer_record 新增列（仅删除新增列，不改原列与原数据）
--    删除顺序与迁移新增顺序相反。
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'grader_comment'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `answer_record` DROP COLUMN `grader_comment`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'graded_at'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `answer_record` DROP COLUMN `graded_at`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'graded_by'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `answer_record` DROP COLUMN `graded_by`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'grading_status'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `answer_record` DROP COLUMN `grading_status`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'answer_json'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `answer_record` DROP COLUMN `answer_json`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'answer_text'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `answer_record` DROP COLUMN `answer_text`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 4. 删除 exam_record 新增列
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'released_by'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam_record` DROP COLUMN `released_by`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'released_at'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam_record` DROP COLUMN `released_at`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'release_status'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam_record` DROP COLUMN `release_status`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'grading_status'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam_record` DROP COLUMN `grading_status`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'subjective_score'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam_record` DROP COLUMN `subjective_score`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 5. 删除 exam 新增列
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam'
    AND column_name = 'manual_total_score'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam` DROP COLUMN `manual_total_score`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam'
    AND column_name = 'manual_question_count'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `exam` DROP COLUMN `manual_question_count`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 6. 删除 question 新增列
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'question'
    AND column_name = 'answer_config'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `question` DROP COLUMN `answer_config`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'question'
    AND column_name = 'grading_mode'
);
SET @ddl = IF(@column_exists > 0, 'ALTER TABLE `question` DROP COLUMN `grading_mode`', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;