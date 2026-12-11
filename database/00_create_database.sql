-- ============================================================
-- 考易通 EasyExam - 数据库与最小权限账号初始化脚本（模板）
-- 适用：MySQL 8.0.x（本机实测 8.0.39）
--
-- 影响范围：
--   1) 新建数据库 easyexam（若不存在）
--   2) 新建本地应用账号 easyexam_dev@localhost 与 easyexam_dev@127.0.0.1
--   3) 仅授予 easyexam 库内的业务与建表权限
--   不会修改、删除任何现有数据库（包括 easyread）
--
-- 执行前必须：
--   1) 将 __EASYEXAM_DB_PASSWORD__ 替换为强密码
--      （建议至少 16 位，包含大小写字母、数字、符号）
--   2) 确认当前连接的是本机 MySQL 8.0.39 实例，避免误连其他环境
--   3) 不要把替换后的真实密码提交到 Git 或写入公开文档
--
-- 建议执行方式（在项目根目录）：
--   mysql -uroot -p < database/00_create_database.sql
-- 本机 root 当前可免密登录；若已设置 root 密码，请使用 -p 输入。
-- ============================================================

CREATE DATABASE IF NOT EXISTS `easyexam`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

-- 本地开发账号：同时覆盖 localhost 与 127.0.0.1，
-- 避免 JDBC 使用 localhost / 127.0.0.1 时出现主机匹配差异。
CREATE USER IF NOT EXISTS 'easyexam_dev'@'localhost'
  IDENTIFIED BY '__EASYEXAM_DB_PASSWORD__';

CREATE USER IF NOT EXISTS 'easyexam_dev'@'127.0.0.1'
  IDENTIFIED BY '__EASYEXAM_DB_PASSWORD__';

-- 仅授权 easyexam 库，不授予全局权限。
-- 包含 DDL 权限是为了让开发阶段可用初始化脚本建表；
-- 生产环境应拆分为迁移账号与只读/读写账号。
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON `easyexam`.* TO 'easyexam_dev'@'localhost';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON `easyexam`.* TO 'easyexam_dev'@'127.0.0.1';

FLUSH PRIVILEGES;

-- 如果账号已存在且需要重置密码，取消下面两行注释后执行：
-- ALTER USER 'easyexam_dev'@'localhost' IDENTIFIED BY '__EASYEXAM_DB_PASSWORD__';
-- ALTER USER 'easyexam_dev'@'127.0.0.1' IDENTIFIED BY '__EASYEXAM_DB_PASSWORD__';

-- 执行后验证：
-- SHOW DATABASES LIKE 'easyexam';
-- SHOW GRANTS FOR 'easyexam_dev'@'localhost';
-- SELECT user, host, plugin FROM mysql.user WHERE user = 'easyexam_dev';
