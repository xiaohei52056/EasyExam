# Day 3-F 全量回归报告

## 1. 结论

**PASS。**

在 Day 3-F 代码修复完成后，使用原有测试脚本和原断言口径执行最终全量回归：

| 模块 | 结果 |
|---|---|
| Day 2 学生核心流程 | **30/30 PASS** |
| D3-A 教师成绩管理 | **46/46 PASS** |
| D3-B 统计接口 | **57/57 PASS** |
| D3-C CSV HTTP/文件/权限 | **43/43 PASS** |
| D3-C 页面下载 | **21/21 PASS** |
| D3-D HTTP/权限/泄漏/只读 | **98/98 PASS** |
| 后端单元测试 | **44/44 PASS** |
| D3-D 小程序页面 | **phase DONE，10 步，7 张截图** |

没有删除测试项，没有放宽断言，没有修改测试期望值迁就实现。

## 2. 执行环境

| 项 | 值 |
|---|---|
| 后端 | `http://127.0.0.1:8080`，Spring Boot jar |
| 前端 | `http://127.0.0.1:5173`，Vite dev server |
| 数据库 | MySQL 8.0.39，`easyexam` |
| JDK | 21.0.13.1，编译目标 17 |
| Node / npm | 22.23.2 / 10.9.8 |
| 微信开发者工具 | IDE 20000 / 自动化 9420 |
| 时区 | `Asia/Shanghai` |

最终回归在同一后端进程、同一数据库上顺序执行；未把不同环境的结果直接拼接。

## 3. 最终回归明细

### 3.1 Day 2

命令：

```powershell
pwsh -NoProfile -File .\scripts\verify-day2f-r2.ps1
```

结果：

```text
TOTAL 30 / PASS 30 / FAIL 0
exam=74 record=639
score=45 first=2026-12-12 19:21:46 second=2026-12-12 19:21:46
```

证据：`docs/evidence/day3f-final-day2.json`。

### 3.2 D3-A

命令：

```powershell
pwsh -NoProfile -File .\scripts\verify-day3a.ps1
```

结果：**46 PASS / 0 FAIL**。证据：`docs/evidence/day3f-final-day3a.json`。

### 3.3 D3-B

命令：

```powershell
pwsh -NoProfile -File .\scripts\verify-day3b.ps1
```

结果：**57 PASS / 0 FAIL**。证据：`docs/evidence/day3f-final-day3b.json`。

### 3.4 D3-C

命令：

```powershell
pwsh -NoProfile -File .\scripts\verify-day3c.ps1
```

结果：**43/43 PASS**。证据：`docs/evidence/day3f-final-day3c.json`。

页面下载：

```powershell
node .\scripts\capture-day3c.js
```

结果：**21/21 PASS**；exam 25；CSV 243 bytes；UTF-8 BOM；固定表头；李同学 100 分；筛选、下载、错误提示均通过。证据：`docs/evidence/day3f-final-day3c-ui.json`。

### 3.5 D3-D

命令：

```powershell
pwsh -NoProfile -File .\scripts\verify-day3d.ps1
node .\scripts\verify-day3d-ui.js 27 student02
```

HTTP/权限/泄漏/只读：**98/98 PASS**。证据：`docs/evidence/day3f-final-day3d.json`。

小程序：**phase DONE，10 步，7 张截图**；record 27 / student02 / 60 分；Q1 正确、Q3 多选错误、Q5 未作答；他人记录 404 提示正常。证据：`docs/evidence/day3f-final-day3d-ui.json` 与 `docs/evidence/day3d-*.png`。

### 3.6 后端单测与前端构建

```powershell
cd easyexam-server; mvn test
cd ..\easyexam-web; npm run build
```

后端：**44 tests / 0 failures / 0 errors / 10 suites**。
前端：生产构建通过，耗时 3.56 s；主 JS chunk **1,665.10 kB**（gzip 543.89 kB），Vite 给出超过 500 kB 的非阻塞警告。

## 4. Day 3-F 专项结果

| 专项 | 结果 | 证据 |
|---|---|---|
| 重复交卷幂等 | **18/18 PASS** | `day3f-idempotency.json` |
| CSV 公式注入 + 505 行导出 | **19/19 PASS** | `day3f-csv.json`、`day3f-csv-export.csv` |
| 安全边界复核 | **22/22 PASS** | `day3f-security.json` |
| 数据库一致性 | **12/12 PASS** | `day3f-db.json` |
| 成绩未开放 409 页面 | HTTP 409 + 页面提示 + 截图 | `day3f-ui-409.json`、`day3f-review-409.png` |

### 4.1 CSV 补测

- 505 条真实考试记录，跨过 500 条批次边界。
- CSV 59,173 bytes，UTF-8 BOM，505 数据行，唯一学生 505。
- 7 类危险文本：`=SUM(1,1)`、`+SUM(1,1)`、`-1+2`、`@SUM(1,1)`、前导空格 + `=`、前导 Tab + `=`、前导换行 + `=`，全部被前置单引号转义。
- 考试标题的公式前缀同样转义。
- 可信成绩 `45`、可信试卷总分 `45` 未被错误转义。
- 无重复、无遗漏，排序与 500 条分批读取顺序一致。

### 4.2 回归过程中出现的一次测试环境问题

在清理 D3-F 夹具前，Day 2 的“学生大厅显示可参加考试”曾失败：数据库已有超过 50 场考试，脚本只请求 `page=1&size=50`，新考试未进入第一页，返回 `state=missing`。这不是交卷/阅卷业务回归；清理本阶段临时考试并恢复 44 场基线后重跑，Day 2 为 **30/30**。该差异已记录，未通过修改脚本断言或伪造数据规避。

## 5. 数据清理

最终回归创建的 Day 2、D3-A、D3-B 临时考试和 409 夹具已清理；D3-C、D3-D 脚本自带清理已完成。清理后：

```text
exam=44
exam_record=48
answer_record=220
sys_user=3
```

数据库结构未变更。

## 6. 结论

Day 2 达到 **30/30**；D3-A 至 D3-D 全部回归通过；后端单测 44/44；前端构建通过；CSV 和数据库专项通过。没有未完成的 P0 回归项。
