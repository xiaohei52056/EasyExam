-- ============================================================
-- 考易通 EasyExam - 演示数据（Stage 0）
-- 适用：MySQL 8.0.x
-- 说明：
--   1) 使用固定主键 + INSERT IGNORE，可重复执行，不会产生重复数据。
--   2) 演示账号密码仅用于本地开发，真实密码保存在 scripts/.env.local。
--   3) 本脚本不删除、不清空任何已有数据。
-- ============================================================

SET NAMES utf8mb4;

-- 演示用户：
--   teacher01（密码见本地 scripts/.env.local）
--   student01（密码见本地 scripts/.env.local）
--   student02（Day 2 跨学生越权测试账号，密码同 student01）
-- 注意：以下为 BCrypt 哈希，仅用于本地演示；上线前必须更换密码。
INSERT IGNORE INTO `sys_user`
  (`id`, `username`, `password`, `real_name`, `role`, `status`)
VALUES
  (1, 'teacher01', '$2b$10$UiuYMynOxumRde9Stl.RhOr62rd.b.4/dcBG1sYifF1WnpATQfYTq', '张老师', 'TEACHER', 1),
  (2, 'student01', '$2b$10$AZfSx/k4s4X4bSo8hl0SY.39bVvy9DwjrNbZxpoIuahNnWmKz61M6', '李同学', 'STUDENT', 1),
  (3, 'student02', '$2b$10$AZfSx/k4s4X4bSo8hl0SY.39bVvy9DwjrNbZxpoIuahNnWmKz61M6', '王同学', 'STUDENT', 1);

-- 演示课程
INSERT IGNORE INTO `subject`
  (`id`, `name`, `code`, `description`, `teacher_id`, `status`)
VALUES
  (1, 'Vue 与微信小程序开发', 'VUE-MP-001', 'Vue 3 与微信原生小程序综合实训课程', 1, 1);

-- 演示题目（单选 / 多选 / 判断）
INSERT IGNORE INTO `question`
  (`id`, `subject_id`, `type`, `content`, `options`, `answer`, `analysis`, `difficulty`, `default_score`, `creator_id`, `status`)
VALUES
  (1, 1, 'SINGLE', 'Vue 3 中用于创建响应式对象的 API 是？',
   JSON_ARRAY(
     JSON_OBJECT('key', 'A', 'text', 'ref'),
     JSON_OBJECT('key', 'B', 'text', 'reactive'),
     JSON_OBJECT('key', 'C', 'text', 'computed'),
     JSON_OBJECT('key', 'D', 'text', 'watch')
   ),
   'B', 'reactive 用于创建对象类型的响应式数据；ref 更适合基础类型。', 2, 20.00, 1, 1),
  (2, 1, 'SINGLE', '微信小程序中用于发起网络请求的 API 是？',
   JSON_ARRAY(
     JSON_OBJECT('key', 'A', 'text', 'wx.request'),
     JSON_OBJECT('key', 'B', 'text', 'wx.navigateTo'),
     JSON_OBJECT('key', 'C', 'text', 'wx.showToast'),
     JSON_OBJECT('key', 'D', 'text', 'wx.setStorage')
   ),
   'A', 'wx.request 用于发起 HTTPS 网络请求。', 1, 20.00, 1, 1),
  (3, 1, 'MULTIPLE', '以下哪些属于 Vue 3 组合式 API？',
   JSON_ARRAY(
     JSON_OBJECT('key', 'A', 'text', 'setup'),
     JSON_OBJECT('key', 'B', 'text', 'ref'),
     JSON_OBJECT('key', 'C', 'text', 'data'),
     JSON_OBJECT('key', 'D', 'text', 'computed')
   ),
   'A,B,D', 'setup、ref、computed 属于组合式 API；data 属于 Options API。', 3, 20.00, 1, 1),
  (4, 1, 'JUDGE', '微信小程序原生开发可以使用 uni-app 替代。',
   JSON_ARRAY(
     JSON_OBJECT('key', 'T', 'text', '正确'),
     JSON_OBJECT('key', 'F', 'text', '错误')
   ),
   'F', '本项目要求使用微信原生小程序，不使用 uni-app 替代。', 2, 20.00, 1, 1),
  (5, 1, 'SINGLE', 'Spring Boot 3 要求的最低 Java 版本是？',
   JSON_ARRAY(
     JSON_OBJECT('key', 'A', 'text', 'Java 8'),
     JSON_OBJECT('key', 'B', 'text', 'Java 11'),
     JSON_OBJECT('key', 'C', 'text', 'Java 17'),
     JSON_OBJECT('key', 'D', 'text', 'Java 21')
   ),
   'C', 'Spring Boot 3.x 最低要求 Java 17。', 2, 20.00, 1, 1);

-- 演示试卷
INSERT IGNORE INTO `paper`
  (`id`, `subject_id`, `title`, `description`, `total_score`, `question_count`, `duration_minutes`, `creator_id`, `status`)
VALUES
  (1, 1, 'Vue 与小程序期末考试卷（演示）', 'Stage 0 演示试卷，共 5 题，满分 100 分。', 100.00, 5, 60, 1, 'PUBLISHED');

-- 试卷题目与分值
INSERT IGNORE INTO `paper_question`
  (`id`, `paper_id`, `question_id`, `score`, `sort_order`)
VALUES
  (1, 1, 1, 20.00, 1),
  (2, 1, 2, 20.00, 2),
  (3, 1, 3, 20.00, 3),
  (4, 1, 4, 20.00, 4),
  (5, 1, 5, 20.00, 5);

-- 演示考试
INSERT IGNORE INTO `exam`
  (`id`, `paper_id`, `subject_id`, `title`, `description`, `start_time`, `end_time`, `duration_minutes`, `status`, `publisher_id`, `published_at`)
VALUES
  (1, 1, 1, '2026 秋季期末考试（演示）', 'Stage 0 演示考试，可直接用于后续答题闭环联调。',
   DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 30 DAY), 60, 'PUBLISHED', 1,
   DATE_SUB(NOW(), INTERVAL 2 DAY));

-- 演示考试记录：student01 已完成一场考试，得分 80
INSERT IGNORE INTO `exam_record`
  (`id`, `exam_id`, `student_id`, `paper_id`, `paper_snapshot`, `status`, `start_time`, `deadline`, `submit_time`, `objective_score`, `total_score`, `correct_count`, `question_count`)
VALUES
  (1, 1, 2, 1,
   JSON_ARRAY(
     JSON_OBJECT('questionId', 1, 'type', 'SINGLE', 'content', 'Vue 3 中用于创建响应式对象的 API 是？',
       'options', JSON_ARRAY(JSON_OBJECT('key', 'A', 'text', 'ref'), JSON_OBJECT('key', 'B', 'text', 'reactive'), JSON_OBJECT('key', 'C', 'text', 'computed'), JSON_OBJECT('key', 'D', 'text', 'watch')),
       'answer', 'B', 'score', 20, 'sortOrder', 1),
     JSON_OBJECT('questionId', 2, 'type', 'SINGLE', 'content', '微信小程序中用于发起网络请求的 API 是？',
       'options', JSON_ARRAY(JSON_OBJECT('key', 'A', 'text', 'wx.request'), JSON_OBJECT('key', 'B', 'text', 'wx.navigateTo'), JSON_OBJECT('key', 'C', 'text', 'wx.showToast'), JSON_OBJECT('key', 'D', 'text', 'wx.setStorage')),
       'answer', 'A', 'score', 20, 'sortOrder', 2),
     JSON_OBJECT('questionId', 3, 'type', 'MULTIPLE', 'content', '以下哪些属于 Vue 3 组合式 API？',
       'options', JSON_ARRAY(JSON_OBJECT('key', 'A', 'text', 'setup'), JSON_OBJECT('key', 'B', 'text', 'ref'), JSON_OBJECT('key', 'C', 'text', 'data'), JSON_OBJECT('key', 'D', 'text', 'computed')),
       'answer', 'A,B,D', 'score', 20, 'sortOrder', 3),
     JSON_OBJECT('questionId', 4, 'type', 'JUDGE', 'content', '微信小程序原生开发可以使用 uni-app 替代。',
       'options', JSON_ARRAY(JSON_OBJECT('key', 'T', 'text', '正确'), JSON_OBJECT('key', 'F', 'text', '错误')),
       'answer', 'F', 'score', 20, 'sortOrder', 4),
     JSON_OBJECT('questionId', 5, 'type', 'SINGLE', 'content', 'Spring Boot 3 要求的最低 Java 版本是？',
       'options', JSON_ARRAY(JSON_OBJECT('key', 'A', 'text', 'Java 8'), JSON_OBJECT('key', 'B', 'text', 'Java 11'), JSON_OBJECT('key', 'C', 'text', 'Java 17'), JSON_OBJECT('key', 'D', 'text', 'Java 21')),
       'answer', 'C', 'score', 20, 'sortOrder', 5)
   ),
   'SUBMITTED', DATE_SUB(NOW(), INTERVAL 2 HOUR), DATE_SUB(NOW(), INTERVAL 1 HOUR), DATE_SUB(NOW(), INTERVAL 50 MINUTE),
   80.00, 80.00, 4, 5);

-- 演示答题记录：第 4 题答错，其余正确
INSERT IGNORE INTO `answer_record`
  (`id`, `exam_record_id`, `question_id`, `question_type`, `answer`, `is_correct`, `score`, `question_score`)
VALUES
  (1, 1, 1, 'SINGLE', 'B', 1, 20.00, 20.00),
  (2, 1, 2, 'SINGLE', 'A', 1, 20.00, 20.00),
  (3, 1, 3, 'MULTIPLE', 'A,B,D', 1, 20.00, 20.00),
  (4, 1, 4, 'JUDGE', 'T', 0, 0.00, 20.00),
  (5, 1, 5, 'SINGLE', 'C', 1, 20.00, 20.00);

-- 演示公告
INSERT IGNORE INTO `announcement`
  (`id`, `title`, `content`, `publisher_id`, `status`, `published_at`)
VALUES
  (1, '欢迎使用考易通演示系统', '当前为 Stage 0 基础环境，后续将开放登录、课程、题库、试卷、考试与成绩功能。', 1, 1, NOW());
