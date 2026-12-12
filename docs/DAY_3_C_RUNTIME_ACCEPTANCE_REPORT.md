# Day 3-C 运行验收报告

- 项目：考易通 EasyExam
- 日期：2026-12-12
- 代码/证据提交：`6b525e3`
- 运行地址：后端 `http://127.0.0.1:8080`，前端 `http://127.0.0.1:5173`
- 结论：**D3-C 功能与真实下载 PASS；Day 2 回归 29/30（既有时间精度风险，详见第 8 节）**

## 1. 验收范围

本轮只验收教师成绩 CSV 导出：

1. 教师登录后进入成绩管理。
2. 选择考试，页面展示 D3-B 统计与 D3-A 成绩列表。
3. 点击“导出 CSV”，浏览器真实下载文件。
4. 校验 HTTP 状态、响应头、BOM、表头、数据行、文件名、特殊字符、权限。
5. 验证筛选/排序与页面一致，默认导出全部匹配记录而不是当前分页。
6. 验证未登录/学生/其他教师/不存在考试/非法参数。
7. 回归 D3-A、D3-B、Day 2，确认没有破坏既有功能。

不包含：D3-D 学生历史答题详情、Excel（xlsx）导出、POI、数据库结构变更、学生核心流程修改。

## 2. 环境与服务

| 项目 | 值 |
|---|---|
| 工程 | `D:\vibe coding\EasyExam` |
| 后端 | Spring Boot 3.5.16，JDK 21.0.13.1，release 17 |
| 前端 | Vue 3 + Vite + Element Plus |
| 数据库 | MySQL 8.0.39，库 `easyexam` |
| 后端端口 | 8080 |
| 前端端口 | 5173 |
| 浏览器 | Chrome，真实下载目录由 `capture-day3c.js` 管理 |

启动方式：

```powershell
cd "D:\vibe coding\EasyExam"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-server.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-web.ps1
```

验收时两个服务均在运行；收尾按 `logs\day3c-server.pid`、`logs\day3c-web.pid` 检查并停止 8080/5173，避免遗留进程。

## 3. 数据库状态

验收后查询：

```sql
SELECT
  (SELECT COUNT(*) FROM exam) AS exams,
  (SELECT COUNT(*) FROM exam_record) AS records,
  (SELECT COUNT(*) FROM answer_record) AS answers,
  (SELECT COUNT(*) FROM sys_user WHERE username LIKE 'd3c%') AS d3c_users,
  (SELECT COUNT(*) FROM exam WHERE title LIKE 'DAY3-C%') AS d3c_exams;
```

实际结果：

```text
38    41    186    0    0
```

说明：

- `d3c_users=0`、`d3c_exams=0`，D3-C 测试考试 36/37 与临时账号已清理。
- 考试/记录/答题总量高于 D3-B 报告，是因为 D3-A/D3-B/Day 2 回归脚本各自创建了验收考试且未删除，属于回归夹具，不是 D3-C 产品数据。
- D3-C 主考试原为 12 条记录（1 进行中、1 超时），已在验收后删除。
- UI 使用 `exam=25`（`DAY3-B 统计验收考试A 155315`），记录 26 李同学 100、27 王同学 60。

## 4. HTTP/文件验收

执行：

```powershell
cd "D:\vibe coding\EasyExam"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-day3c.ps1
```

结果：**43/43 PASS**，证据 `docs/evidence/day3c-http.json`。

关键实际值：

| 项目 | 实际 |
|---|---|
| HTTP | 200 |
| Content-Type | `text/csv; charset=UTF-8` |
| BOM | `239,187,191` |
| 数据行 | 12（超过默认单页 10） |
| 表头 | 10 列顺序完全匹配 |
| 文件名 | `考试成绩_DAY3-C 导出验收,_特殊_考试 165942_20261212_165943.csv` |
| CRLF | 14 段 |
| 答案/解析/逐题字段 | 0 命中 |
| 正常交卷 | student01 100、student02 60 |
| 超时交卷 | 赵 同学 70 / 超时交卷 |
| 进行中 | 钱同学 空成绩 / 进行中 |
| 公式注入 | `'=SUM(1,1)同学` |
| 逗号/引号姓名 | `王,同学`、`李"同学` 正确回读 |
| 空考试 | BOM + 表头，0 数据行，134 bytes |
| 权限 | 401 / 403 / 404 / 404 |
| 参数校验 | 负分 400，非法排序 400 |

完整 CSV：`docs/evidence/day3c-export.csv`（1574 bytes，12 数据行）。

## 5. UI 与真实下载

执行：

```powershell
cd "D:\vibe coding\EasyExam"
node .\scripts\capture-day3c.js
```

结果：`docs/evidence/day3c-ui.json` 中所有断言为 `true`（21 项）。

真实浏览器下载：

| 项目 | 值 |
|---|---|
| 文件名 | `考试成绩_DAY3-B 统计验收考试A 155315_20261212_170408.csv` |
| 大小 | 243 bytes |
| BOM | 存在 |
| 表头 | 10 列正确 |
| 数据行 | 1 |
| 数据 | 李同学 100，已交卷 |
| 固定副本 | `docs/evidence/day3c-ui-download.csv` |

页面断言：

- 初始页：导出按钮可见、考试 25 已选、李同学/王同学列表存在、无错误提示。
- 筛选“李同学”：`共 1 条记录`、列表只剩李同学、导出按钮仍可用。
- 成功提示：“成绩 CSV 已开始下载”。
- 阻断导出接口：显示“成绩导出失败，请稍后重试”，列表仍展示，按钮恢复非 disabled/非 loading。

截图：

1. `docs/evidence/day3c-export-page.png` — 正常成绩页、统计图、列表、导出按钮。
2. `docs/evidence/day3c-export-filtered.png` — 筛选李同学、共 1 条、导出按钮。
3. `docs/evidence/day3c-export-error.png` — 阻断导出后的错误提示与列表。

## 6. 自动化测试与构建

| 项目 | 命令 | 结果 |
|---|---|---|
| 后端编译 | `mvn -q -DskipTests compile` | PASS |
| 后端单测 | `mvn -q test` | PASS，36/36 |
| 前端构建 | `npm run build` | PASS，仅有 chunk 体积警告 |
| D3-C HTTP | `scripts\verify-day3c.ps1` | PASS，43/43 |
| D3-C UI | `node scripts\capture-day3c.js` | PASS，21 项全 true |

前端构建产物（验收时）：

- `dist/index.html` 0.57 kB
- CSS `index-D3uoTIJL.css` 372.82 kB / gzip 50.88 kB
- JS `index-Cc8XpmWB.js` 1,665.10 kB / gzip 543.89 kB

## 7. 回归

| 回归 | 结果 | 证据 |
|---|---|---|
| D3-A 成绩列表/详情 | 46/46 PASS | `day3c-day3a-regression.json` |
| D3-B 统计 | 57/57 PASS | `day3c-day3b-regression.json` |
| Day 2 考试闭环 | 29/30（两次） | `day3c-day2-regression-run1.json`、`run2.json` |

D3-A/D3-B 原证据 `day3a-http.json`、`day3b-http.json` 已从 `59aa744` 恢复，未被本轮覆盖；回归结果另存 `day3c-*` 文件。

## 8. 已知问题

1. **Day 2 重复交卷时间断言 29/30**
   - run1：`score=45 first=17:01:36 second=17:01:37`
   - run2：`score=45 first=17:01:53 second=17:01:54`
   - 分数不变，未重复阅卷；数据库 `submit_time` 比 `updated_at` 大 1 秒。
   - 根因是响应使用含纳秒的 `LocalDateTime` 截断到秒，而 MySQL `DATETIME(0)` 四舍五入到下一秒。
   - 不是 D3-C 引入；按任务边界未改学生核心流程。
2. **公式注入口径**：只检查首字符，带前导空格的变体未覆盖。
3. **大数据量**：分批逻辑已实现，但未做 500+ 条压力测试。
4. **错误页视觉**：顶部 toast 与导航存在层叠，功能断言通过。
5. **数据库总量**：回归夹具使考试/记录数高于 D3-B，不代表产品数据异常。

## 9. 验收结论

| 项目 | 结论 |
|---|---|
| 教师成绩 CSV 导出 | **PASS** |
| 导出范围/筛选/排序与页面一致 | **PASS** |
| UTF-8 BOM / RFC 4180 / CRLF | **PASS** |
| 中文文件名 / 非法字符清理 | **PASS** |
| 公式注入防护 | **PASS（首字符口径）** |
| 权限与越权防护 | **PASS** |
| 不导出标准答案/解析/逐题内容 | **PASS** |
| 真实浏览器下载 | **PASS** |
| D3-A 回归 | **PASS，46/46** |
| D3-B 回归 | **PASS，57/57** |
| Day 2 回归 | **PARTIAL，29/30（既有时间精度问题）** |

D3-C 功能验收通过；Day 2 回归未达到 30/30，按事实记录，不伪报全绿。D3-C 完成后停止，不进入 D3-D。

## 10. 复现步骤

1. 启动 MySQL，确认 `easyexam` 可连接。
2. 启动后端 8080、前端 5173。
3. 浏览器打开 `http://127.0.0.1:5173`，用教师账号登录。
4. 进入“成绩管理”，选择有记录的考试（如 exam 25）。
5. 点击“导出 CSV”，确认浏览器下载中文文件名，Excel 打开无乱码。
6. 运行 `scripts\verify-day3c.ps1` 和 `node scripts\capture-day3c.js` 复核证据。
7. 如只需清理测试数据，确认 `d3c%` 用户与 `DAY3-C%` 考试为 0；回归夹具按需保留或另行清理。
