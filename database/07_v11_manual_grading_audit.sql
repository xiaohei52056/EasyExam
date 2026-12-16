-- V1.1 / A2-PRE-2 人工阅卷审计表迁移
-- 仅新增 grading_audit 表与索引，不修改 01-06 已验收迁移，不改写既有业务数据。
-- 可重复执行；回滚脚本见 07_v11_rollback.sql。

USE `easyexam`;

CREATE TABLE IF NOT EXISTS `grading_audit` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '审计记录主键',
  `exam_record_id` BIGINT NOT NULL COMMENT '考试记录 ID（exam_record.id）',
  `question_id` BIGINT NOT NULL COMMENT '题目 ID（快照中的 question_id）',
  `operator_id` BIGINT NOT NULL COMMENT '评分教师 ID（sys_user.id，来自 JWT）',
  `old_score` DECIMAL(6,2) NULL COMMENT '修改前得分；首次评分为 NULL',
  `new_score` DECIMAL(6,2) NOT NULL COMMENT '本次评分后得分（2 位小数）',
  `comment_changed` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '评语是否变化：0 否，1 是',
  `comment_summary` VARCHAR(200) NULL COMMENT '本次评语摘要（最多 200 字符，不含完整敏感上下文）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  PRIMARY KEY (`id`),
  KEY `idx_grading_audit_record` (`exam_record_id`, `question_id`, `id`),
  KEY `idx_grading_audit_operator` (`operator_id`, `created_at`),
  CONSTRAINT `fk_grading_audit_record` FOREIGN KEY (`exam_record_id`) REFERENCES `exam_record` (`id`),
  CONSTRAINT `fk_grading_audit_question` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`),
  CONSTRAINT `fk_grading_audit_operator` FOREIGN KEY (`operator_id`) REFERENCES `sys_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='人工阅卷评分审计表';