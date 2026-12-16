-- ============================================================
-- 考易通 EasyExam V1.1 / A1-2 增量迁移脚本
-- 文件：database/06_v11_file_storage.sql
-- 适用：MySQL 8.0.x，基于 00~05 已执行完成的数据库
--
-- 说明：
--   1) 本脚本只新增 file_object.storage_provider 列，用于记录文件实际所属的存储提供者
--      （LOCAL / CLOUDBASE），不修改、不删除 01~05 的任何列、索引与业务数据。
--   2) 不写死 USE 数据库，所有检查均基于 DATABASE()。
--   3) 脚本可重复执行（幂等）：先查 information_schema 再动态执行。
--   4) 执行前必须先用 mysqldump 备份目标库；回滚脚本：database/06_v11_rollback.sql。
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
  @column_exists = 0,
  'ALTER TABLE `file_object` ADD COLUMN `storage_provider` VARCHAR(32) NOT NULL DEFAULT ''LOCAL'' COMMENT ''存储提供者：LOCAL / CLOUDBASE'' AFTER `updated_at`',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;