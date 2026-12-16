-- V1.1 / A2-PRE-2 回滚脚本：仅移除本次新增的 grading_audit 审计表。
-- 注意：回滚会删除评分审计记录，执行前必须先备份；不修改 01-06 已验收迁移与任何既有业务表。

USE `easyexam`;

DROP TABLE IF EXISTS `grading_audit`;