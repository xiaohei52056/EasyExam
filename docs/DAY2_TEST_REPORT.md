# 考易通 EasyExam - Day 2 自动化与真实验证报告

执行时间：2026-12-11  
环境：JDK 21.0.13.1（编译目标 17）、Spring Boot 3.5.16、MySQL 8.0.39、Node 22.23.2。  
后端：`http://127.0.0.1:8080`，健康版本 `0.3.0-day2`，数据库 `easyexam`，账号 `easyexam_dev@127.0.0.1`。

## 1. 后端编译与打包

| 项目 | 命令 | 结果 |
|---|---|---|
| 编译 | `mvn -B -DskipTests compile` | PASS，BUILD SUCCESS |
| 单元测试 | `mvn -B test` | PASS，21 tests / 0 failures / 0 errors |
| 打包 | `mvn -B -DskipTests package` | PASS，BUILD SUCCESS，9.313 s |

日志：

- `logs/day2-compile-1.log`
- `logs/day2-test-final.log`
- `logs/day2-package-1.log`

## 2. 学生接口答案隔离与越权（真实 HTTP）

脚本：`scripts/verify-day2-security.ps1`  
执行：`pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/verify-day2-security.ps1`  
结果：**PASS**，17 项检查 + 6 类响应禁止字段检查。

覆盖：

- 大厅、详情、开始、重复开始、保存、恢复、提交、重复提交
- 交卷后修改 409
- 学生1读学生2记录/成绩/改答案 404
- 学生2读学生1记录/改答案 404
- 教师冒充学生 403
- 未登录 401
- 过期 Token 401
- 详情、开始、恢复、保存、成绩、历史响应均无 `answer`、`correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`、`referenceAnswer`

证据：`docs/evidence/day2-security-evidence.md`、`.json`  
最近一次测试考试：`examId=8`，`recordId=5`，总分 12。

## 3. 状态、超时与评分边界（真实 HTTP）

脚本：`scripts/verify-day2-edge.ps1`  
结果：**PASS**，12 项检查。

覆盖：

- 未开始考试状态 `NOT_STARTED`，开始 409
- 进行中状态 `IN_PROGRESS`
- 超时后读取答题页 409
- 超时自动交卷 `TIMEOUT_SUBMITTED`
- 超时总分 12、正确 1、错误 2、未答 1
- 超时后不能重新开始 409
- 已结束考试状态 `ENDED`，开始 409
- 多选只选一个不得分；判断题错误不得分；未答 0 分

证据：`docs/evidence/day2-edge-evidence.md`

## 4. 数据库证据

脚本：`scripts/verify-day2-db.ps1`  
结果：**PASS**，查询 `exam_record`、`answer_record`、`exam`。

关键结果：

- 全对记录：45 分，正确 4，错误 0，未答 0
- 部分错误记录：12 分，正确 1，错误 2，未答 1
- 安全隔离记录：12 分，正确 1，错误 1，未答 2
- `answer_record` 分值来自快照（12/18/5/10），未答记录得 0 分

证据：`docs/evidence/day2-db-evidence.md`

## 5. 小程序静态检查

脚本：`scripts/check-miniprogram.js`  
结果：**PASS**

- JS 语法：12 个
- JSON 解析：10 个
- WXML 标签：7 个
- WXSS：8 个
- `app.json` 页面文件完整性：7 个页面全部存在
- 入口页：`pages/login/login`

日志：`logs/day2-miniprogram-static.log`

## 6. 微信开发者工具真实运行

状态：**BLOCKED**

实测命令：

```powershell
D:\微信web开发者工具\cli.bat islogin
```

实际输出：

```text
[error] IDE service port disabled. To use CLI Call, please enter y to confirm enabling CLI capability, or manually open IDE -> Settings -> Security Settings, and set Service Port On.
[error] 工具的服务端口已关闭。
```

因此以下项目未验证，不能标记 PASS：

- 微信开发者工具编译小程序
- 学生真实登录并进入考试大厅
- 小程序真实答题、自动保存、恢复、交卷
- 小程序真实成绩与历史页面
- 小程序完整闭环截图

解除方式：打开微信开发者工具 → 登录 → 设置 → 安全设置 → 开启服务端口；然后导入 `easyexam-miniprogram`，确认 `urlCheck:false`，使用 `student01` 登录。

## 7. 执行注意

`verify-day2-security.ps1`、`verify-day2-edge.ps1` 含中文，需使用 PowerShell 7（`pwsh`）执行。使用 Windows PowerShell 5.1 直接执行会因 UTF-8 无 BOM 源码按 ANSI 解析而报语法错误；该问题属于脚本运行环境，不是接口或业务失败。

## 8. 结论

| 项目 | 结果 |
|---|---|
| 后端答案隔离 | PASS |
| 后端越权防护 | PASS |
| 后端考试闭环 | PASS |
| 自动阅卷与成绩 | PASS |
| 数据库落库 | PASS |
| 小程序静态检查 | PASS |
| 小程序真实运行 | BLOCKED |
| Day 2 整体 | PARTIAL |
