# Day 3-A 真实运行验收报告

- 阶段：Day 3-A（教师成绩管理）
- 验收时间：2026-12-12 15:33 ～ 15:45（UTC+8）
- 代码提交：`914cba5`
- 运行环境：Windows / 本机 `DESKTOP-BPSN2MR`
- 验收结论：**PASS**
- 未进入 D3-B / D3-C / D3-D

---

## 1. 运行环境

| 项 | 实际值 |
| --- | --- |
| JDK | OpenJDK 21.0.13.1 LTS（编译目标 Java 17） |
| Maven | 3.9.16（`D:\maven\apache-maven-3.9.16`） |
| Spring Boot | 3.5.16，端口 8080 |
| MySQL | 8.0.39，库 `easyexam`，端口 3306 |
| Node | 22.23.2 |
| npm | 10.9.8 |
| Vue / Vite | 3.5.47 / 8.4.2 |
| Element Plus | 2.14.9 |
| 浏览器 | Chrome（headless，CDP 9222） |
| 后端健康检查 | `GET /api/health` → `{"status":"UP"}` |

启动方式：

```powershell
# 后端
.\scripts\run-server.ps1

# 前端
.\scripts\run-web.ps1
# 访问 http://127.0.0.1:5173
```

---

## 2. 真实运行链路

1. 教师 `teacher01` 登录 → 进入“成绩管理”。
2. 自动创建并发布考试 A（exam 22，试卷 1，5 题 100 分）。
3. `student01` 开始考试、作答 5 题、交卷 → 自动阅卷 100 分。
4. `student02` 开始考试、答错 1 题、交卷 → 自动阅卷 80 分。
5. 教师在成绩页看到 2 条记录，按成绩排序、姓名筛选、分数筛选、分页。
6. 教师打开 student02 详情，看到 5 题逐题明细、标准答案、解析、得分。
7. 创建考试 B（exam 23），`student02` 只开局不交卷 → 教师看到“进行中”，详情对错/得分为 null。
8. 教师访问既有超时考试（exam 19）→ 状态 `TIMEOUT_SUBMITTED`、45 分、有交卷时间。
9. 用临时 `teacher02` 访问 teacher01 的考试 → 404；学生 token 访问 → 403；无 token → 401。

---

## 3. 真实数据

| exam_id | 标题 | 记录数 | 状态 | 分数 |
| ---: | --- | ---: | --- | --- |
| 22 | DAY3-A 成绩验收考试A 153503 | 2 | SUBMITTED ×2 | 100 / 80 |
| 23 | DAY3-A 成绩验收考试B 153503 | 1 | IN_PROGRESS | 未出分 |
| 19 | DAY2-F-R2 真实超时等待考试 224741 | 1 | TIMEOUT_SUBMITTED | 45 |
| 24 | Day 2 回归复测考试 | 1 | SUBMITTED | 45 |

数据库实测（2026-12-12 15:41）：

- `exam` 24 条、`exam_record` 25 条、`answer_record` 110 条。
- 新增 record 22/23/24 与 `answer_record` 一致性校验异常 0。

---

## 4. 真实截图

| 截图 | 路径 | 内容 |
| --- | --- | --- |
| 成绩列表 | `docs/evidence/day3a-grades.png` | 考试 A 两条记录：王同学 80、李同学 100；筛选/排序/分页完整 |
| 成绩详情 | `docs/evidence/day3a-grade-detail.png` | 王同学详情：80/100、4 对 1 错、5 题逐题、正确答案与得分 |
| 成绩入口 | `docs/evidence/day3a-exams-entry.png` | 考试管理页操作列“成绩”按钮，共 23 场考试 |
| 空状态 | `docs/evidence/day3a-grades-empty.png` | exam 13 无记录，显示“当前考试暂无符合条件的成绩记录” |
| 错误状态 | `docs/evidence/day3a-grades-error.png` | 阻断成绩接口后显示“成绩加载失败，请稍后重试”，不白屏 |

截图由 `scripts/capture-day3a.js` 使用 Chrome CDP 实际渲染并 `Page.captureScreenshot` 生成，不是设计稿或静态拼接。

---

## 5. 验收清单

### 5.1 后端（A）

| 项 | 结果 | 证据 |
| --- | --- | --- |
| 按考试查询成绩列表 | PASS | HTTP #10-#12 |
| 分页 | PASS | HTTP #22-#24 |
| 姓名筛选 | PASS | HTTP #15-#16 |
| 成绩筛选（区间） | PASS | HTTP #18-#19 |
| 交卷状态筛选 | PASS | HTTP #17、#32 |
| 成绩排序 | PASS | HTTP #20-#21 |
| 单学生成绩详情 | PASS | HTTP #25-#31 |
| 教师考试归属校验 | PASS | HTTP #40-#43 |
| 未交卷处理 | PASS | HTTP #32-#34 |
| 超时交卷处理 | PASS | HTTP #35-#37 |
| 复用既有阅卷结果 | PASS | 未改 `StudentExamService` / `StudentAnswerGrader` |
| 不修改数据库结构 | PASS | `database/**` 零改动 |
| 不接收前端 publisherId | PASS | 只从 `SecurityUtils.currentUserId()` 取 |

### 5.2 DTO（B）

| 项 | 结果 |
| --- | --- |
| 成绩列表 DTO | PASS（`ExamRecordView`） |
| 成绩详情 DTO | PASS（`ExamRecordDetail` + `ExamRecordQuestion`） |
| 统计 DTO（D3-B 预留） | PASS（`ExamStatistics` + `ScoreBucket`，未暴露接口） |
| 不返回 Entity | PASS（Controller 只返回 DTO） |

### 5.3 前端（C）

| 项 | 结果 | 证据 |
| --- | --- | --- |
| 成绩管理入口 | PASS | 顶部导航 + 考试页“成绩”按钮 |
| 页面风格一致 | PASS | 复用 `page-heading` / `page-card` / `toolbar` |
| 列表 | PASS | 截图 `day3a-grades.png` |
| 筛选/排序/分页 | PASS | HTTP + 页面控件 |
| 学生详情 | PASS | 截图 `day3a-grade-detail.png` |
| 加载状态 | PASS | `v-loading` |
| 空状态 | PASS | 截图 `day3a-grades-empty.png` |
| 错误状态 | PASS | 截图 `day3a-grades-error.png` |
| 无静态假数据 | PASS | 全部来自 `/api/exams/{id}/records` |

### 5.4 安全测试（D）

| 项 | 结果 |
| --- | --- |
| 教师访问自己考试：允许 | PASS |
| 教师访问其他教师考试：拒绝 | PASS（404） |
| 未登录访问：拒绝 | PASS（401） |
| 学生访问教师接口：拒绝 | PASS（403） |
| 修改考试 ID 越权：拒绝 | PASS（404） |
| 不存在考试：正确返回 | PASS（404） |
| 未交卷记录：不显示为正常成绩 | PASS（`IN_PROGRESS` + null） |
| 超时交卷：状态与成绩一致 | PASS（45 分） |

详见 `docs/DAY_3_A_SECURITY_TEST_REPORT.md`。

### 5.5 回归（E）

| 项 | 结果 |
| --- | --- |
| Day 1 教师端功能 | PASS（课程/题库/试卷/考试创建发布） |
| Day 2 学生考试完整闭环 | PASS（开始→保存→恢复→交卷→阅卷→成绩） |
| 答案隔离 | PASS（学生接口无 `answer`/`analysis`） |
| 越权防护 | PASS（学生/教师互访 403、跨学生 404） |
| 重复交卷幂等 | PASS（分数与交卷时间不变） |
| 超时自动交卷 | PASS（`TIMEOUT_SUBMITTED` 45 分） |
| 成绩与数据库一致性 | PASS（3 项校验异常 0） |

Day 2 回归：30 / 30 PASS；单元测试：27 / 27 PASS。

---

## 6. 构建与运行证据

| 命令 | 结果 |
| --- | --- |
| `mvn -q -DskipTests compile` | 通过 |
| `mvn -q test` | 27 通过 |
| `npm run build` | 通过；`dist/assets/index-*.js` 约 1.15 MB（历史体积） |
| `scripts/verify-day3a.ps1` | 46/46 PASS |
| `scripts/verify-day2f-r2.ps1` | 30/30 PASS |
| `scripts/capture-day3a.js` | 13 项页面断言全部 true |

后端日志：仅 SpringDoc 默认启用提示，无 ERROR / 未处理异常。
浏览器控制台：无 Vue 编译错误；截图页面渲染正常。

---

## 7. Git

| 提交 | 内容 |
| --- | --- |
| `914cba5` | Day 3-A 代码、脚本、5 张截图、2 份 JSON 证据 |
| 待收尾提交 | 4 份 Day 3-A 文档、`PROGRESS.md`、`API_CONTRACT.md` |

提交前检查：

- 未提交 `scripts/.env.local`。
- 未提交 `logs/`、`easyexam-web/dist/`、Chrome profile。
- Day 2 原证据 `docs/evidence/day2f-r2-regression.json` 未被覆盖（回归结果另存为 `day3a-day2-regression.json`）。

---

## 8. 已知限制

1. **进行中记录不主动结算**：教师查看 `IN_PROGRESS` 不会触发学生侧超时阅卷；需学生下次访问或交卷。该行为与 Day 2 一致，本阶段未改核心流程。
2. **教师详情展示标准答案**：教师是考试所有者，属于允许范围；学生接口仍完全隔离。
3. **测试数据留存**：exam 22/23/24、record 22-25 留在演示库，用于后续 D3-B 统计演示；未删除。
4. **未实现 D3-B/C/D**：按要求停止，不提前开发。
5. **CSV/Excel 未提供**：本阶段页面无导出按钮。

---

## 9. 验收结论

Day 3-A 任务书要求的功能、DTO、前端、安全测试、回归测试全部完成，且有真实接口、真实数据库、真实页面截图佐证。

**结论：PASS。停止在 Day 3-A，等待负责人验收后再进入 D3-B。**
