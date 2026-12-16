-- ============================================================
-- 考易通 EasyExam V1.1 / A1-1 增量迁移脚本
-- 文件：database/05_v11_question_types_and_grading.sql
-- 适用：MySQL 8.0.x，基于 00~04 已执行完成的 V1.0 数据库
--
-- 说明：
--   1) 本脚本只做增量变更：新增列、新增索引、新增文件相关表、回填新增字段。
--      不修改、不缩短、不删除任何 V1.0 既有列与既有业务数据。
--   2) 不写死 USE 数据库，所有检查均基于 DATABASE()。
--      执行前请先显式选择目标库，例如：
--        mysql --host=... --user=... --password=... --database=easyexam < database/05_v11_question_types_and_grading.sql
--   3) 脚本可重复执行（幂等）：列/索引先查 information_schema 再动态执行；
--      新表使用 CREATE TABLE IF NOT EXISTS；回填只命中尚未回填的旧记录。
--   4) 执行前必须先用 mysqldump 备份目标库；禁止直接在唯一开发库上做首次验证。
--   5) 回滚脚本：database/05_v11_rollback.sql（仅应急手工执行，回滚前再次备份）。
-- ============================================================

SET NAMES utf8mb4;

-- ------------------------------------------------------------
-- 1. question：阅卷模式与题型配置（版本化 JSON）
--    原有 type / answer / options / analysis 等列及取值保持不变：
--    旧题型仍为 SINGLE / MULTIPLE / JUDGE，新题型为 FILL / SHORT / MEDIA / CODE。
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'question'
    AND column_name = 'grading_mode'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `question` ADD COLUMN `grading_mode` VARCHAR(20) NOT NULL DEFAULT ''AUTO'' COMMENT ''阅卷模式：AUTO / MANUAL'' AFTER `type`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'question'
    AND column_name = 'answer_config'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `question` ADD COLUMN `answer_config` JSON NULL COMMENT ''题型配置 JSON（version=1，按题型严格校验）'' AFTER `answer`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 2. exam：发布快照中的人工阅卷题数量与对应总分
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam'
    AND column_name = 'manual_question_count'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam` ADD COLUMN `manual_question_count` INT NOT NULL DEFAULT 0 COMMENT ''发布快照中的人工阅卷题数量'' AFTER `duration_minutes`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam'
    AND column_name = 'manual_total_score'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam` ADD COLUMN `manual_total_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00 COMMENT ''发布快照中的人工阅卷题总分'' AFTER `manual_question_count`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 3. exam_record：主观题得分、阅卷状态、成绩发布状态与发布审计
--    历史记录回填规则（见第 6 节）：
--    - SUBMITTED / TIMEOUT_SUBMITTED 旧记录 -> AUTO_COMPLETED + PUBLISHED
--    - IN_PROGRESS 旧记录 -> grading_status = NULL + NOT_READY
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'exam_record'
    AND column_name = 'subjective_score'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam_record` ADD COLUMN `subjective_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00 COMMENT ''主观题得分'' AFTER `objective_score`',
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
    AND column_name = 'grading_status'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam_record` ADD COLUMN `grading_status` VARCHAR(20) NULL COMMENT ''阅卷状态：AUTO_COMPLETED / PENDING_MANUAL / GRADING / COMPLETED；进行中为 NULL'' AFTER `question_count`',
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
    AND column_name = 'release_status'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam_record` ADD COLUMN `release_status` VARCHAR(20) NOT NULL DEFAULT ''PUBLISHED'' COMMENT ''成绩发布状态：NOT_READY / READY / PUBLISHED；默认值兼容 V1.0 直插已交卷记录'' AFTER `grading_status`',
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
    AND column_name = 'released_at'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam_record` ADD COLUMN `released_at` DATETIME NULL COMMENT ''成绩发布时间'' AFTER `release_status`',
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
    AND column_name = 'released_by'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `exam_record` ADD COLUMN `released_by` BIGINT NULL COMMENT ''成绩发布教师 ID'' AFTER `released_at`',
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
  @index_exists = 0,
  'ALTER TABLE `exam_record` ADD INDEX `idx_exam_record_grading` (`exam_id`, `grading_status`)',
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
  @index_exists = 0,
  'ALTER TABLE `exam_record` ADD INDEX `idx_exam_record_release` (`exam_id`, `release_status`)',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 4. answer_record：新题型作答内容与人工阅卷字段
--    旧 3 题型仍只读写 answer 列，answer_text / answer_json 保持 NULL。
-- ------------------------------------------------------------
SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'answer_text'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `answer_record` ADD COLUMN `answer_text` MEDIUMTEXT NULL COMMENT ''长文本作答：SHORT 正文 / CODE 源代码 / MEDIA 文字说明'' AFTER `answer`',
  'SELECT 1'
);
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
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `answer_record` ADD COLUMN `answer_json` JSON NULL COMMENT ''结构化作答：FILL 各空答案 / CODE 语言 / MEDIA 附件键'' AFTER `answer_text`',
  'SELECT 1'
);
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
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `answer_record` ADD COLUMN `grading_status` VARCHAR(20) NOT NULL DEFAULT ''AUTO_GRADED'' COMMENT ''单题阅卷状态：AUTO_GRADED / PENDING_MANUAL / GRADED_MANUAL'' AFTER `question_score`',
  'SELECT 1'
);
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
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `answer_record` ADD COLUMN `graded_by` BIGINT NULL COMMENT ''人工阅卷教师 ID'' AFTER `grading_status`',
  'SELECT 1'
);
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
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `answer_record` ADD COLUMN `graded_at` DATETIME NULL COMMENT ''人工阅卷完成时间'' AFTER `graded_by`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND column_name = 'grader_comment'
);
SET @ddl = IF(
  @column_exists = 0,
  'ALTER TABLE `answer_record` ADD COLUMN `grader_comment` VARCHAR(1000) NULL COMMENT ''教师评语'' AFTER `graded_at`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @index_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'answer_record'
    AND index_name = 'idx_answer_record_grading'
);
SET @ddl = IF(
  @index_exists = 0,
  'ALTER TABLE `answer_record` ADD INDEX `idx_answer_record_grading` (`exam_record_id`, `grading_status`)',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 5. 新增文件对象表与答卷附件绑定表
--    本阶段仅建表；上传/下载 API 与存储实现留待 A1-2。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `file_object` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `file_key` VARCHAR(64) NOT NULL COMMENT '对外暴露的随机文件键（如 f_ + UUID）',
  `original_name` VARCHAR(255) NOT NULL COMMENT '清理后的原始文件名',
  `stored_path` VARCHAR(500) NOT NULL COMMENT '相对存储根目录的路径',
  `content_type` VARCHAR(100) NOT NULL COMMENT '服务端识别出的 MIME',
  `file_kind` VARCHAR(20) NOT NULL COMMENT '文件类型：IMAGE / AUDIO / VIDEO / DOC',
  `size_bytes` BIGINT NOT NULL COMMENT '字节数',
  `sha256` CHAR(64) NOT NULL COMMENT 'SHA-256 摘要',
  `uploader_id` BIGINT NOT NULL COMMENT '上传学生 ID',
  `status` VARCHAR(20) NOT NULL DEFAULT 'TEMP' COMMENT '状态：TEMP / BOUND / DELETED',
  `bound_record_id` BIGINT NULL COMMENT '绑定的 exam_record.id',
  `bound_question_id` BIGINT NULL COMMENT '绑定的题目 ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_file_key` (`file_key`),
  KEY `idx_file_uploader_status` (`uploader_id`, `status`),
  KEY `idx_file_bound` (`bound_record_id`, `bound_question_id`),
  CONSTRAINT `fk_file_object_uploader` FOREIGN KEY (`uploader_id`) REFERENCES `sys_user` (`id`),
  CONSTRAINT `fk_file_object_record` FOREIGN KEY (`bound_record_id`) REFERENCES `exam_record` (`id`),
  CONSTRAINT `fk_file_object_question` FOREIGN KEY (`bound_question_id`) REFERENCES `question` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='文件对象表';

CREATE TABLE IF NOT EXISTS `answer_attachment` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `answer_record_id` BIGINT NOT NULL COMMENT '作答记录 ID',
  `exam_record_id` BIGINT NOT NULL COMMENT '考试记录 ID（冗余便于权限校验与查询）',
  `question_id` BIGINT NOT NULL COMMENT '题目 ID',
  `file_id` BIGINT NOT NULL COMMENT 'file_object.id',
  `sort_order` INT NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_answer_attachment` (`answer_record_id`, `file_id`),
  KEY `idx_answer_attachment_exam_record` (`exam_record_id`),
  KEY `idx_answer_attachment_file` (`file_id`),
  KEY `idx_answer_attachment_question` (`question_id`),
  CONSTRAINT `fk_answer_attachment_answer_record` FOREIGN KEY (`answer_record_id`) REFERENCES `answer_record` (`id`),
  CONSTRAINT `fk_answer_attachment_exam_record` FOREIGN KEY (`exam_record_id`) REFERENCES `exam_record` (`id`),
  CONSTRAINT `fk_answer_attachment_question` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`),
  CONSTRAINT `fk_answer_attachment_file` FOREIGN KEY (`file_id`) REFERENCES `file_object` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='答卷附件绑定表';

-- ------------------------------------------------------------
-- 6. 历史数据回填（只处理尚未回填的旧记录，重复执行安全）
-- ------------------------------------------------------------
-- 6.1 旧题目：新增列默认 AUTO；兜底清理空值，不触碰 MANUAL 新数据。
UPDATE `question`
SET `grading_mode` = 'AUTO',
    `updated_at` = `updated_at`
WHERE `grading_mode` IS NULL OR `grading_mode` = '';

-- 6.2 历史已交卷记录：保持 V1.0 “交卷即可见成绩”的行为。
UPDATE `exam_record`
SET `grading_status` = 'AUTO_COMPLETED',
    `subjective_score` = 0.00,
    `release_status` = 'PUBLISHED',
    `released_at` = COALESCE(`released_at`, `submit_time`),
    `updated_at` = `updated_at`
WHERE `status` IN ('SUBMITTED', 'TIMEOUT_SUBMITTED')
  AND (`grading_status` IS NULL OR `grading_status` = '')
  AND `release_status` = 'PUBLISHED';

-- 6.3 历史进行中记录：成绩未就绪，不允许被当作已发布成绩。
UPDATE `exam_record`
SET `grading_status` = NULL,
    `release_status` = 'NOT_READY',
    `subjective_score` = 0.00,
    `updated_at` = `updated_at`
WHERE `status` = 'IN_PROGRESS'
  AND (`release_status` IS NULL OR `release_status` = '' OR `release_status` = 'PUBLISHED');

-- 6.4 历史答题记录：均为旧 3 种客观题，标记为自动阅卷完成。
UPDATE `answer_record`
SET `grading_status` = 'AUTO_GRADED',
    `updated_at` = `updated_at`
WHERE `grading_status` IS NULL OR `grading_status` = '';