-- ============================================================
-- 考易通 EasyExam V1.1 / A1-2 增量迁移回滚脚本（仅应急手工执行）
-- 文件：database/06_v11_rollback.sql
--
-- 警告：会删除 file_object.storage_provider 列及其记录提供者的数据。
-- 执行前必须再次备份数据库，并确认没有依赖 CLOUDBASE 元数据的文件记录。
-- ============================================================

SET NAMES utf8mb4;

SET @column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'file_object'
    AND column_name = 'storage_provider'
);
SET @ddl = IF(
  @column_exists = 1,
  'ALTER TABLE `file_object` DROP COLUMN `storage_provider`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;