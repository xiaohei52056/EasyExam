# Day 3-D 运行验收报告：学生历史答题详情

## 1. 验收结论

| 项 | 结论 |
|---|---|
| D3-D 功能 | **PASS** |
| 真实 HTTP/权限/泄漏/只读 | **98/98 PASS** |
| 小程序真实页面 | **PASS（phase DONE，10 步，7 张截图）** |
| 后端单测 | **42/42 PASS** |
| D3-C 页面下载回归 | **21/21 true** |
| D3-A/B/C 回归 | 46/46、57/57、43/43 |
| Day 2 核心回归 | **PARTIAL（29/30，既有时间精度问题）** |

D3-D 核心功能通过；Day 2 的 1 项失败与本阶段无关，未通过修改学生核心流程追求全绿。

## 2. 运行环境

| 项 | 实际值 |
|---|---|
| 操作系统 | Windows |
| JDK | 21.0.13.1 `D:\jdk21` |
| Maven | 3.9.16 `D:\maven\apache-maven-3.9.16` |
| Java 编译目标 | 17 |
| Node.js | 22.23.2 |
| MySQL | 8.0.39，数据库 `easyexam` |
| 后端 | `http://127.0.0.1:8080`，PID 10252 |
| 微信开发者工具 | IDE 端口 20000，自动化端口 9420，SDK 3.18.2 |
| 小程序项目 | `D:\vibe coding\EasyExam\easyexam-miniprogram` |
| 测试记录 | record 27 / student02 / 60 分 |
| D3-C 页面回归夹具 | exam 48 / 李同学 100、王同学 60 |

## 3. 静态检查

| 检查 | 结果 |
|---|---|
| `node --check pages/review/review.js` | PASS |
| `node --check pages/result/result.js` | PASS |
| `node --check utils/api.js` | PASS |
| `node --check scripts/verify-day3d-ui.js` | PASS |
| `app.json` JSON 解析 | PASS，8 个页面 |
| `pages/review/review` 注册 | PASS |
| `scripts/check-miniprogram.js` | PASS，12 JSON / 8 WXML / 9 WXSS |

## 4. 后端单测

命令：

```powershell
cd D:\vibe coding\EasyExam\easyexam-server
$env:JAVA_HOME='D:\jdk21'
D:\maven\apache-maven-3.9.16\bin\mvn.cmd -q test
```

结果：

```text
tests=42 failures=0 errors=0 skipped=0 suites=10
exit=0
```

本阶段新增 6 个测试：

- 5 个 `StudentReviewServiceTest`：本人成功、题目顺序、未作答、他人 404、进行中 409、已交卷未阅卷 409、教师 403、逐题得分。
- 1 个 `StudentDtoSecurityTest` 方法：review 专用 DTO 才允许出现答案、解析、判题和逐题得分。

## 5. 真实 HTTP 验收

命令：

```powershell
cd D:\vibe coding\EasyExam
.\scripts\verify-day3d.ps1
```

结果：

```text
=== Day 3-D 验收完成：98/98 PASS ===
生成时间：2026-12-12 18:45:41
测试考试：exam 54
测试记录：92、93、94、95、96
临时账号前缀：d3d184537
```

覆盖：

- 学生本人正常交卷、成绩 80：HTTP 200。
- 单选错题、多选正确、判断题正确、题目顺序、选项顺序、解析非空。
- student02 多选错误 + 未作答，成绩 60；未作答 `isCorrect=null`、`answerStatus=UNANSWERED`。
- 超时交卷 100 分可查看。
- 他人记录 404、不存在记录 404、教师 403、未登录 401、进行中 409、已交卷未阅卷 409。
- 重复开始返回同一答卷。
- 逐题得分之和与汇总成绩一致：80、60。
- 10 个开放前/非开放场景泄漏扫描全部 0 命中。
- 重复查询前后数据库记录、状态、总分、交卷时间不变；两次详情响应一致。
- 测试考试、5 条记录、临时账号已清理。

证据：

- `docs/evidence/day3d-http.json`
- `docs/evidence/day3d-review-student01.json`
- `docs/evidence/day3d-review-student02.json`

## 6. 小程序真实页面验收

命令：

```powershell
cd D:\vibe coding\EasyExam
$env:NODE_PATH='D:\vibe coding\EasyExam\logs\mp-auto\node_modules'
node .\scripts\verify-day3d-ui.js
```

最终结果：

```text
phase=DONE
steps=10
screenshots=7
recordId=27
student02 / 王同学 / 60 分
```

执行步骤：

1. 连接自动化端口 9420。
2. 读取 `systemInfo`：`devtools`、iPhone 12/13 Pro、SDK 3.18.2。
3. 清空会话并回到登录页。
4. 输入 `student02` 登录，进入考试大厅；大厅加载完成，20 场考试。
5. 打开历史考试；17 条记录，目标 record 27 位于索引 10。
6. 点击目标记录，进入成绩页：60/100，答对 3、答错 1、未答 1。
7. 点击“查看答题详情”，进入 review 页。
8. 校验 5 道题：Q1 正确、Q2 正确、Q3 错误、Q4 正确、Q5 未作答；每题得分 20/20/0/20/0；解析非空。
9. 向上/向下滚动，截取 review 中部和底部。
10. 使用 record 26 验证他人记录：页面显示“无权访问该考试记录，或记录不存在”。

真实页面观测值：

| 项 | 页面显示 |
|---|---|
| 考试名称 | DAY3-B 统计验收考试A 155315 |
| 学生 | 王同学 |
| 总分 | 100 |
| 实际得分 | 60 |
| 答对/答错/未答 | 3 / 1 / 1 |
| 开放状态 | 成绩已开放 |
| Q1 单选 | 正确，B. reactive，20/20 |
| Q2 单选 | 正确，A. wx.request，20/20 |
| Q3 多选 | 错误，我的答案 A、B；正确答案 A、B、D；0/20 |
| Q4 判断 | 正确，错误 / 错误，20/20 |
| Q5 单选 | 未作答，正确答案 C. Java 17，0/20 |

截图：

- `docs/evidence/day3d-login.png`
- `docs/evidence/day3d-history.png`
- `docs/evidence/day3d-result.png`
- `docs/evidence/day3d-review-top.png`
- `docs/evidence/day3d-review-mid.png`
- `docs/evidence/day3d-review-bottom.png`
- `docs/evidence/day3d-review-denied.png`

运行说明：

- 微信开发者工具窗口最小化时，`App.captureScreenshot` 会返回 `timeout waiting for automator response`。首次尝试曾因此失败，日志为 `logs/day3d-ui-run*.log`。
- 恢复并保持开发者工具窗口可见后，最终运行成功；`docs/evidence/day3d-ui.json` 为最终 `phase=DONE` 证据。
- UI 自动化覆盖正常详情和他人记录无权访问；成绩未开放 409 分支由真实 HTTP 验收覆盖，页面错误分支已实现但未单独截图。

## 7. D3-C 页面下载回归

命令：

```powershell
cd D:\vibe coding\EasyExam
node .\scripts\capture-day3c.js
```

结果：

```text
initialChecks 6/6 true
filterChecks 3/3 true
downloadChecks 8/8 true
successToast true
errorChecks 3/3 true
合计 21/21 true
```

实际下载：

- 文件名：`考试成绩_DAY3-B 统计验收考试A 183516_20261212_184259.csv`
- 大小：243 bytes
- UTF-8 BOM：是
- 表头正确
- 1 条数据行
- 李同学，100 分
- 无标准答案字段

证据：

- `docs/evidence/day3d-day3c-ui-regression.json`
- `docs/evidence/day3d-day3c-ui-download.csv`
- `docs/evidence/day3d-day3c-export-page.png`
- `docs/evidence/day3d-day3c-export-filtered.png`
- `docs/evidence/day3d-day3c-export-error.png`

## 8. 回归结果

| 回归 | 结果 | 证据 |
|---|---|---|
| D3-C HTTP/文件 | **43/43 PASS** | `day3d-day3c-regression.json` |
| D3-C 页面下载 | **21/21 true** | `day3d-day3c-ui-regression.json` |
| D3-B 统计 | **57/57 PASS** | `day3d-day3b-regression.json` |
| D3-A 成绩管理 | **46/46 PASS** | `day3d-day3a-regression.json` |
| Day 2 核心流程 | **29/30 PARTIAL** | `day3d-day2-regression.json` |

Day 2 失败项：

```text
重复交卷幂等（成绩与交卷时间不变）
exam=53 record=91
score=45 first=2026-12-12 18:35:50 second=2026-12-12 18:35:51
```

分数不变，交卷时间多 1 秒。根因是首次交卷 `LocalDateTime` 含纳秒，JSON 截断后 MySQL `DATETIME(0)` 四舍五入到下一秒。该问题在 Day 3-C 已记录，本阶段未修改学生核心流程。

## 9. 数据库核对

D3-D 测试数据已清理：

| 检查 | 结果 |
|---|---|
| exam 54 是否仍存在 | 0 |
| 临时账号 `d3d184537%` 是否仍存在 | 0 |
| 测试记录 92–96 是否仍存在 | 0 |

回归后数据库总量：

| 表 | 数量 |
|---|---:|
| exam | 44 |
| exam_record | 48 |
| answer_record | 220 |
| sys_user | 3 |

说明：44/48/220 包含 D3-A/B 回归和 Day 2 回归保留的考试夹具，不是 D3-D 测试数据。D3-D 创建的 exam 54、记录 92–96、临时账号均已删除。

## 10. 证据清单

| 证据 | 用途 |
|---|---|
| `docs/evidence/day3d-http.json` | 98 项 HTTP/权限/泄漏/只读断言 |
| `docs/evidence/day3d-review-student01.json` | 80 分逐题响应 |
| `docs/evidence/day3d-review-student02.json` | 60 分、多选错误、未作答逐题响应 |
| `docs/evidence/day3d-ui.json` | 小程序 10 步真实运行记录 |
| `docs/evidence/day3d-review-top.png` | review 顶部概览与 Q1 |
| `docs/evidence/day3d-review-mid.png` | review 中部 Q2/Q3 |
| `docs/evidence/day3d-review-bottom.png` | review 底部 Q4/Q5 与解析 |
| `docs/evidence/day3d-review-denied.png` | 他人记录无权访问 |
| `docs/evidence/day3d-day2-regression.json` | Day 2 29/30 明细 |
| `docs/evidence/day3d-day3a-regression.json` | D3-A 46/46 |
| `docs/evidence/day3d-day3b-regression.json` | D3-B 57/57 |
| `docs/evidence/day3d-day3c-regression.json` | D3-C 43/43 |
| `docs/evidence/day3d-day3c-ui-regression.json` | D3-C 页面下载 21/21 |

## 11. 验收结论

**D3-D PASS。**

- 后端真实返回本人已开放成绩的完整答题详情。
- 小程序真实登录、历史考试、成绩页、review 页和越权提示均已运行并截图。
- 答案、解析、判题和逐题得分只在开放后的 review 接口出现。
- D3-A/B/C 语义未被破坏。
- 数据库无结构变更，D3-D 测试数据已清理。

Day 2 回归保持 **PARTIAL（29/30）**，失败项为既有重复交卷时间 +1 秒问题，未隐藏、未通过修改核心流程规避。

停在 Day 3-D 验收点，未进入 Day 3-F。
