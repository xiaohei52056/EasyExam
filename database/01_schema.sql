-- ============================================================
-- 考易通 EasyExam - 核心表结构（Stage 0）
-- 适用：MySQL 8.0.x
-- 说明：
--   1) 本脚本只创建表，不删除、不清空任何已有表。
--   2) 所有业务表统一使用 created_at / updated_at。
--   3) 需要保留历史的数据使用 deleted 逻辑删除字段。
--   4) 题型仅支持 SINGLE / MULTIPLE / JUDGE。
-- ============================================================

SET NAMES utf8mb4;

-- 1. 用户表
CREATE TABLE IF NOT EXISTS `sys_user` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `username` VARCHAR(50) NOT NULL COMMENT '登录名',
  `password` VARCHAR(100) NOT NULL COMMENT 'BCrypt 密码哈希',
  `real_name` VARCHAR(50) NOT NULL DEFAULT '' COMMENT '姓名',
  `role` VARCHAR(20) NOT NULL COMMENT '角色：TEACHER / STUDENT',
  `status` TINYINT NOT NULL DEFAULT 1 COMMENT '状态：1 启用，0 禁用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sys_user_username` (`username`),
  KEY `idx_sys_user_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户表';

-- 2. 课程表
CREATE TABLE IF NOT EXISTS `subject` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name` VARCHAR(100) NOT NULL COMMENT '课程名称',
  `code` VARCHAR(50) NOT NULL COMMENT '课程编码',
  `description` VARCHAR(500) NOT NULL DEFAULT '' COMMENT '课程描述',
  `teacher_id` BIGINT NOT NULL COMMENT '授课教师',
  `status` TINYINT NOT NULL DEFAULT 1 COMMENT '状态：1 启用，0 停用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_subject_code` (`code`),
  KEY `idx_subject_teacher` (`teacher_id`),
  CONSTRAINT `fk_subject_teacher` FOREIGN KEY (`teacher_id`) REFERENCES `sys_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='课程表';

-- 3. 题库表
CREATE TABLE IF NOT EXISTS `question` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `subject_id` BIGINT NOT NULL COMMENT '所属课程',
  `type` VARCHAR(20) NOT NULL COMMENT '题型：SINGLE / MULTIPLE / JUDGE',
  `content` TEXT NOT NULL COMMENT '题干',
  `options` JSON NULL COMMENT '选项 JSON 数组，例如 [{"key":"A","text":"..."}]',
  `answer` VARCHAR(255) NOT NULL COMMENT '标准答案：单选 A，多选 A,C，判断 T/F',
  `analysis` TEXT NULL COMMENT '解析',
  `difficulty` TINYINT NOT NULL DEFAULT 3 COMMENT '难度 1-5',
  `default_score` DECIMAL(5,2) NOT NULL DEFAULT 5.00 COMMENT '默认分值',
  `creator_id` BIGINT NOT NULL COMMENT '创建教师',
  `status` TINYINT NOT NULL DEFAULT 1 COMMENT '状态：1 启用，0 停用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  KEY `idx_question_subject` (`subject_id`),
  KEY `idx_question_type` (`type`),
  KEY `idx_question_creator` (`creator_id`),
  CONSTRAINT `fk_question_subject` FOREIGN KEY (`subject_id`) REFERENCES `subject` (`id`),
  CONSTRAINT `fk_question_creator` FOREIGN KEY (`creator_id`) REFERENCES `sys_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='题库表';

-- 4. 试卷表
CREATE TABLE IF NOT EXISTS `paper` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `subject_id` BIGINT NOT NULL COMMENT '所属课程',
  `title` VARCHAR(200) NOT NULL COMMENT '试卷标题',
  `description` VARCHAR(500) NOT NULL DEFAULT '' COMMENT '试卷说明',
  `total_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00 COMMENT '总分',
  `question_count` INT NOT NULL DEFAULT 0 COMMENT '题目数量',
  `duration_minutes` INT NOT NULL DEFAULT 60 COMMENT '考试时长（分钟）',
  `creator_id` BIGINT NOT NULL COMMENT '创建教师',
  `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT '状态：DRAFT / PUBLISHED / CLOSED',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  KEY `idx_paper_subject` (`subject_id`),
  KEY `idx_paper_creator` (`creator_id`),
  KEY `idx_paper_status` (`status`),
  CONSTRAINT `fk_paper_subject` FOREIGN KEY (`subject_id`) REFERENCES `subject` (`id`),
  CONSTRAINT `fk_paper_creator` FOREIGN KEY (`creator_id`) REFERENCES `sys_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='试卷表';

-- 5. 试卷题目关联表
CREATE TABLE IF NOT EXISTS `paper_question` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `paper_id` BIGINT NOT NULL COMMENT '试卷 ID',
  `question_id` BIGINT NOT NULL COMMENT '题目 ID',
  `score` DECIMAL(5,2) NOT NULL COMMENT '本卷中的分值',
  `sort_order` INT NOT NULL DEFAULT 0 COMMENT '题目顺序',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_paper_question` (`paper_id`, `question_id`),
  KEY `idx_paper_question_paper` (`paper_id`),
  KEY `idx_paper_question_question` (`question_id`),
  CONSTRAINT `fk_paper_question_paper` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`id`),
  CONSTRAINT `fk_paper_question_question` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='试卷题目关联表';

-- 6. 考试表
CREATE TABLE IF NOT EXISTS `exam` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `paper_id` BIGINT NOT NULL COMMENT '试卷 ID',
  `subject_id` BIGINT NOT NULL COMMENT '课程 ID',
  `title` VARCHAR(200) NOT NULL COMMENT '考试标题',
  `description` VARCHAR(500) NOT NULL DEFAULT '' COMMENT '考试说明',
  `paper_snapshot` JSON NULL COMMENT '发布时冻结的试卷题目与分值快照',
  `start_time` DATETIME NOT NULL COMMENT '允许开始时间',
  `end_time` DATETIME NOT NULL COMMENT '最晚结束时间',
  `duration_minutes` INT NOT NULL DEFAULT 60 COMMENT '考试时长（分钟）',
  `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT' COMMENT '状态：DRAFT / PUBLISHED / CLOSED',
  `publisher_id` BIGINT NOT NULL COMMENT '发布教师',
  `published_at` DATETIME NULL COMMENT '发布时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  KEY `idx_exam_paper` (`paper_id`),
  KEY `idx_exam_subject` (`subject_id`),
  KEY `idx_exam_status` (`status`),
  KEY `idx_exam_time` (`start_time`, `end_time`),
  CONSTRAINT `fk_exam_paper` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`id`),
  CONSTRAINT `fk_exam_subject` FOREIGN KEY (`subject_id`) REFERENCES `subject` (`id`),
  CONSTRAINT `fk_exam_publisher` FOREIGN KEY (`publisher_id`) REFERENCES `sys_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='考试表';

-- 7. 考试记录表
CREATE TABLE IF NOT EXISTS `exam_record` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `exam_id` BIGINT NOT NULL COMMENT '考试 ID',
  `student_id` BIGINT NOT NULL COMMENT '学生 ID',
  `paper_id` BIGINT NOT NULL COMMENT '试卷 ID',
  `paper_snapshot` JSON NOT NULL COMMENT '开考时的试卷题目与分值快照',
  `status` VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS' COMMENT '状态：IN_PROGRESS / SUBMITTED / TIMEOUT_SUBMITTED',
  `start_time` DATETIME NOT NULL COMMENT '开始答题时间（服务端）',
  `deadline` DATETIME NOT NULL COMMENT '本场截止时间（服务端）',
  `submit_time` DATETIME NULL COMMENT '交卷时间',
  `objective_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00 COMMENT '客观题得分',
  `total_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00 COMMENT '总得分',
  `correct_count` INT NOT NULL DEFAULT 0 COMMENT '答对题数',
  `wrong_count` INT NOT NULL DEFAULT 0 COMMENT '错误题数',
  `unanswered_count` INT NOT NULL DEFAULT 0 COMMENT '未答题数',
  `question_count` INT NOT NULL DEFAULT 0 COMMENT '题目总数',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_exam_record_student` (`exam_id`, `student_id`),
  KEY `idx_exam_record_student` (`student_id`),
  KEY `idx_exam_record_status` (`status`),
  CONSTRAINT `fk_exam_record_exam` FOREIGN KEY (`exam_id`) REFERENCES `exam` (`id`),
  CONSTRAINT `fk_exam_record_student` FOREIGN KEY (`student_id`) REFERENCES `sys_user` (`id`),
  CONSTRAINT `fk_exam_record_paper` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='考试记录表';

-- 8. 答题记录表
CREATE TABLE IF NOT EXISTS `answer_record` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `exam_record_id` BIGINT NOT NULL COMMENT '考试记录 ID',
  `question_id` BIGINT NOT NULL COMMENT '题目 ID',
  `question_type` VARCHAR(20) NOT NULL COMMENT '题型快照',
  `answer` VARCHAR(255) NOT NULL DEFAULT '' COMMENT '学生答案',
  `is_correct` TINYINT NOT NULL DEFAULT 0 COMMENT '是否正确：1 正确，0 错误',
  `score` DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '本题得分',
  `question_score` DECIMAL(5,2) NOT NULL COMMENT '本题分值快照',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_answer_record` (`exam_record_id`, `question_id`),
  KEY `idx_answer_record_question` (`question_id`),
  CONSTRAINT `fk_answer_record_exam_record` FOREIGN KEY (`exam_record_id`) REFERENCES `exam_record` (`id`),
  CONSTRAINT `fk_answer_record_question` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='答题记录表';

-- 9. 公告表
CREATE TABLE IF NOT EXISTS `announcement` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `title` VARCHAR(200) NOT NULL COMMENT '公告标题',
  `content` TEXT NOT NULL COMMENT '公告内容',
  `publisher_id` BIGINT NOT NULL COMMENT '发布人',
  `status` TINYINT NOT NULL DEFAULT 1 COMMENT '状态：1 发布，0 草稿',
  `published_at` DATETIME NULL COMMENT '发布时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted` TINYINT NOT NULL DEFAULT 0 COMMENT '逻辑删除：0 正常，1 删除',
  PRIMARY KEY (`id`),
  KEY `idx_announcement_status` (`status`),
  KEY `idx_announcement_published` (`published_at`),
  CONSTRAINT `fk_announcement_publisher` FOREIGN KEY (`publisher_id`) REFERENCES `sys_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='公告表';
