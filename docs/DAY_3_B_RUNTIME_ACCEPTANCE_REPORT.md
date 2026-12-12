# Day 3-B 真实运行验收报告

- 阶段：Day 3-B（教师成绩页 ECharts 统计）
- 验收时间：2026-12-12 15:53 ～ 16:05（UTC+8）
- 代码/证据提交：`057def6`
- 运行环境：Windows / 本机 `DESKTOP-BPSN2MR`
- 验收结论：**PASS**
- 未进入 D3-C / D3-D

---

## 1. 运行环境

| 项 | 实际值 |
| --- | --- |
| JDK | OpenJDK 21.0.13.1 LTS（编译目标 17） |
| Maven | 3.9.16 |
| Spring Boot | 3.5.16，8080 |
| MySQL | 8.0.39，`easyexam`，3306 |
| Node | 22.23.2 |
| npm | 10.9.8 |
| Vue / Vite | 3.5.47 / 8.4.2 |
| Element Plus | 2.14.9 |
| ECharts | 6.1.0（既有依赖，本阶段首次实际使用） |
| 浏览器 | Chrome headless，CDP 9222 |
| 后端健康 | `GET /api/health` → `status=UP` |

启动方式：

```powershell
# 后端
.\scripts\run-server.ps1

# 前端
.\scripts\run-web.ps1
# http://127.0.0.1:5173
```

---

## 2. 真实运行链路

1. `teacher01` 登录，进入“成绩管理”。
2. 创建并发布考试 A（id=25，试卷 1，5 题 / 100 分）。
3. `student01` 作答 5 题全对，交卷 → 100 分。
4. `student02` 第 3 题多选答错、第 5 题不答，交卷 → 60 分（3 对 / 1 错 / 1 未答）。
5. 教师打开考试 A 统计：
   - 概览：参考 2、已交卷 2、未交卷 0、平均 80、最高 100、最低 60、及格率 100%、优秀率 50%；
   - 分布：60-69% 1 人、90-100% 1 人；
   - 题目：第 3 题多选 2 人作答 1 人正确（50%）、第 5 题 1 人作答 1 人正确（未答不计分母）。
6. 创建并发布考试 B（id=26），`student02` 只开局不交卷 → 统计参考 1、已交卷 0、未交卷 1，平均/比率 null，图表空状态。
7. 创建并发布考试 C（id=27），无记录 → 统计 0 人、比率 null、分布全 0、逐题正确率 null，页面无 NaN。
8. 阻断 `/statistics` 接口 → 统计区显示可读错误与“重试”，成绩列表仍可用。
9. 恢复接口后重新进入 → 图表重新加载，canvas 仍为 2 个，无重复实例。

---

## 3. 真实数据

| exam_id | 标题 | 记录 | 状态 | 分数 |
| ---: | --- | --- | --- | --- |
| 25 | DAY3-B 统计验收考试A 155315 | 26 / 27 | SUBMITTED ×2 | 100 / 60 |
| 26 | DAY3-B 统计验收考试B 155315 | 28 | IN_PROGRESS | 未出分 |
| 27 | DAY3-B 统计验收考试C 155315 | 无 | — | — |

数据库实测：

- exam 25 记录 2 条，平均 80.00、最高 100.00、最低 60.00。
- 第 3 题答题 2 人、正确 1 人。
- 当前库总计：31 场考试、33 条考试记录、148 条答题记录（含 Day 3-A/Day 2 回归数据）。

---

## 4. 真实截图

| 截图 | 路径 | 内容 |
| --- | --- | --- |
| 正常统计 | `docs/evidence/day3b-statistics.png` | 8 张概览卡片、成绩分布柱状图、题目正确率柱状图、成绩列表 |
| 进行中考试 | `docs/evidence/day3b-statistics-inprogress.png` | 参考 1 / 已交卷 0 / 未交卷 1；平均/比率 `—`；两个图表空状态 |
| 空考试 | `docs/evidence/day3b-statistics-empty.png` | 0 人、比率 `—`、分布全 0、题目正确率空状态、列表空状态 |
| 统计接口错误 | `docs/evidence/day3b-statistics-error.png` | “统计数据加载失败，请稍后重试”+ 重试；成绩列表仍显示 2 条 |

截图由 `scripts/capture-day3b.js` 使用 Chrome CDP `Page.captureScreenshot` 实际渲染生成；同时记录：

- canvas 数量 2；
- 宽度 1138、高度 320；
- canvas `toDataURL()` 长度 20102 / 26798，证明不是空白画布。

---

## 5. 验收清单

### 5.1 后端

| 项 | 结果 | 证据 |
| --- | --- | --- |
| 新增统计接口 | PASS | `GET /api/exams/{examId}/statistics` |
| JWT 教师身份 | PASS | 未登录 401 |
| 考试 publisher_id 校验 | PASS | 其他教师 404 |
| 不接受前端 publisherId | PASS | 接口无该参数 |
| 复用成绩记录与快照 | PASS | 3 次批量查询，不重新阅卷 |
| 不返回标准答案/解析 | PASS | 字段扫描 0 命中 |
| 统一统计 DTO | PASS | `ExamStatistics` |
| 空考试合法空统计 | PASS | exam 27，比率 null |
| 及格/优秀口径 | PASS | 总分 60% / 85% |
| 避免 N+1 | PASS | 记录 1 次、答题 1 次批量查询 |

### 5.2 统计指标

| 指标 | 结果 |
| --- | --- |
| 参考人数 | PASS（全部考试记录） |
| 已交卷人数 | PASS（含超时交卷） |
| 未交卷人数 | PASS |
| 平均分 | PASS（仅有效成绩） |
| 最高/最低分 | PASS（仅有效成绩） |
| 及格率 | PASS（总分 60%，60 分恰好及格） |
| 优秀率 | PASS（总分 85%） |
| 总分非固定 100 | PASS（单测 200 分制） |
| 分母 0 返回 null | PASS |
| 不伪造 0% | PASS |

### 5.3 图表

| 项 | 结果 | 证据 |
| --- | --- | --- |
| 成绩分布柱状图 | PASS | 截图像素、5 个区间 |
| 题目正确率柱状图 | PASS | 截图像素、5 题 |
| 标题/坐标轴/图例/tooltip | PASS | 页面 DOM + canvas |
| 题号/题型 | PASS | x 轴“第 N 题 + 题型” |
| 未答不计分母 | PASS | 第 5 题 1/1 |
| 多选正确率 | PASS | 第 3 题 2/1 = 50% |
| 无 3D/过度装饰 | PASS | 纯 2D 柱状图 |

### 5.4 前端状态

| 项 | 结果 |
| --- | --- |
| 真实接口 | PASS |
| 切换考试重新加载 | PASS（A/B/C 三场） |
| loading | PASS（`v-loading`） |
| 空数据 | PASS（B/C 截图） |
| 接口错误 | PASS（错误截图） |
| 错误重试 | PASS（按钮） |
| 响应式 | PASS（1200px 下 canvas 宽度变化） |
| 销毁释放 | PASS（`onBeforeUnmount` dispose + observer 断开） |
| 不重复建图 | PASS（重进后 canvas=2，父容器唯一） |
| 数据更新刷新 | PASS（`setOption(..., true)`） |

### 5.5 安全

| 项 | 结果 |
| --- | --- |
| 教师本人 | PASS |
| 其他教师 | PASS（404） |
| 未登录 | PASS（401） |
| 学生 | PASS（403） |
| 不存在考试 | PASS（404） |
| 修改 examId | PASS（无法越权） |
| 答案字段泄漏 | PASS（0 命中） |

### 5.6 回归

| 项 | 结果 |
| --- | --- |
| Day 3-A 46 项 | PASS |
| Day 2 30 项 | PASS（复跑） |
| 教师端原功能 | PASS（课程/题库/试卷/考试/成绩列表） |
| 学生端闭环 | PASS（开始/保存/恢复/交卷/阅卷/成绩） |

---

## 6. 构建与运行证据

| 命令 | 结果 |
| --- | --- |
| `mvn -q -DskipTests compile` | PASS |
| `mvn -q test` | 32 PASS |
| `npm run build` | PASS，4.14 s |
| `scripts/verify-day3b.ps1` | 57/57 PASS |
| `scripts/capture-day3b.js` | 28/28 true |
| `scripts/verify-day3a.ps1` | 46/46 PASS |
| `scripts/verify-day2f-r2.ps1` | 30/30 PASS（复跑） |

后端日志：无 ERROR / Exception。
前端日志：无构建错误。
浏览器：页面正常渲染，2 个 ECharts canvas 有实际像素。

---

## 7. Git

| 提交 | 内容 |
| --- | --- |
| `057def6` | Day 3-B 后端统计、前端组件、测试脚本、4 张截图、证据 JSON |
| 待收尾提交 | 4 份 Day 3-B 文档、`PROGRESS.md`、`API_CONTRACT.md` |

未提交：`scripts/.env.local`、`logs/`、`dist/`、Chrome profile。
原 Day 3-A / Day 2 证据已还原，未被回归脚本覆盖。

---

## 8. 已知限制

1. **既有 submitTime 精度问题**：Day 2 首次回归 29/30，重复交卷的 `submitTime` 因 MySQL DATETIME 秒级四舍五入偶发 +1 秒；分数不变、未重复阅卷。本阶段未修改学生核心流程，复跑 30/30。
2. **进行中记录不主动结算**：统计不会触发学生超时交卷；超时记录需学生下次访问或交卷后才计入已交卷。
3. **题目正确率分母为答题人数**：未答不计分母；页面已注明。
4. **统计实时聚合**：每次请求重新计算，未加缓存；当前 33 条记录无性能问题。
5. **bundle 体积**：ECharts 引入后主包约 1.66 MB（gzip 543 KB），仅有 Vite chunk 体积警告；未做路由懒加载。
6. **测试数据留存**：exam 25/26/27、record 26/27/28 保留在演示库。

---

## 9. 验收结论

Day 3-B 的统计接口、概览指标、成绩分布、题目正确率、前端 ECharts、安全与回归均取得真实运行证据：

- 57 项 HTTP、32 项单测、28 项 UI 断言、46 项 Day 3-A、30 项 Day 2 全部通过；
- 数据库聚合与接口结果一致；
- 空考试、进行中考试、接口错误均有可读状态；
- 未修改数据库、自动阅卷和学生考试核心流程。

**结论：PASS。停止在 Day 3-B，等待负责人验收后再进入 D3-C。**
