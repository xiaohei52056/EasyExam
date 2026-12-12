# 考易通 EasyExam - 测试说明（Day 3-F）

## 1. 前置条件

| 项 | 要求 |
|---|---|
| MySQL | 8.0.39，`easyexam` 库已初始化 |
| 后端 | `http://127.0.0.1:8080` 已启动 |
| 前端 | `http://127.0.0.1:5173` 已启动（D3-C 页面测试需要） |
| 微信开发者工具 | `easyexam-miniprogram` 已打开，自动化端口 9420 可用（小程序测试需要） |
| 环境变量 | `scripts/.env.local` 已配置数据库和演示账号密码 |
| Node | 22.23.2，小程序自动化模块位于 `logs/mp-auto/node_modules` |

启动方式：

```powershell
.\scripts\run-server.ps1
.\scripts\run-web.ps1
```

小程序自动化：

```powershell
& 'D:\微信web开发者工具\cli.bat' auto --auto-port 9420
```

测试账号通过 `DEMO_TEACHER_USERNAME` / `DEMO_TEACHER_PASSWORD` / `DEMO_STUDENT_USERNAME` / `DEMO_STUDENT_PASSWORD` 读取，不在文档中保存明文密码。

## 2. 后端单元测试与构建

```powershell
cd easyexam-server
mvn test
mvn -DskipTests package

cd ..\easyexam-web
npm run build
```

Day 3-F 结果：后端 **44/44**（10 个测试套件）；Vue 生产构建通过，存在主 chunk 约 1.665 MB 的非阻塞警告。

## 3. 回归脚本

| 测试 | 命令 | 期望 |
|---|---|---|
| Day 2 核心流程 | `pwsh -NoProfile -File .\scripts\verify-day2f-r2.ps1` | **30/30** |
| D3-A 教师成绩管理 | `pwsh -NoProfile -File .\scripts\verify-day3a.ps1` | **46/46** |
| D3-B 统计接口 | `pwsh -NoProfile -File .\scripts\verify-day3b.ps1` | **57/57** |
| D3-C CSV HTTP/文件 | `pwsh -NoProfile -File .\scripts\verify-day3c.ps1` | **43/43** |
| D3-C 页面下载 | `node .\scripts\capture-day3c.js` | **21/21** |
| D3-D HTTP/权限/泄漏/只读 | `pwsh -NoProfile -File .\scripts\verify-day3d.ps1` | **98/98** |
| D3-D 小程序页面 | `node .\scripts\verify-day3d-ui.js 27 student02` | 10 步、7 截图、phase DONE |

D3-C 页面测试要求前端在 5173 运行；脚本会临时启动 Chrome CDP 9222，并读取 `docs/evidence/day3c-http.json` 的 `fixtures.uiExamId`（当前为 25）。D3-D 小程序测试要求开发者工具窗口未最小化；若 `mp.screenshot` 超时，先恢复并前置窗口。

## 4. Day 3-F 专项测试

| 测试 | 命令 | 期望 |
|---|---|---|
| 重复交卷幂等（立即/间隔/多次/超时/并发） | `pwsh -NoProfile -File .\scripts\verify-day3f-idempotency.ps1` | **18/18** |
| CSV 公式注入 + 505 行导出 | `pwsh -NoProfile -File .\scripts\verify-day3f-csv.ps1` | **19/19** |
| 安全边界最终复核 | `pwsh -NoProfile -File .\scripts\verify-day3f-security.ps1` | **22/22** |
| 数据库一致性 | `pwsh -NoProfile -File .\scripts\verify-day3f-db.ps1` | **12/12** |
| 409 页面真实截图 | 先准备 `logs/day3f-409-fixture.json`，再执行 `node .\scripts\verify-day3f-409-ui.js` | HTTP 409 + 页面提示 + 截图 |

409 页面测试需要一个“已交卷但 submit_time 为空”的隔离考试记录。测试脚本不伪造静态页面，接口返回 409 后才截图；夹具用完即清理。

## 5. 证据位置

```text
docs/evidence/day3f-final-day2.json
docs/evidence/day3f-final-day3a.json
docs/evidence/day3f-final-day3b.json
docs/evidence/day3f-final-day3c.json
docs/evidence/day3f-final-day3c-ui.json
docs/evidence/day3f-final-day3d.json
docs/evidence/day3f-final-day3d-ui.json
docs/evidence/day3f-idempotency.json
docs/evidence/day3f-csv.json
docs/evidence/day3f-csv-export.csv
docs/evidence/day3f-security.json
docs/evidence/day3f-db.json
docs/evidence/day3f-ui-409.json
docs/evidence/day3f-review-409.png
```

## 6. 数据边界

- 回归临时考试、临时教师/学生账号、505 行 CSV 夹具、409 页面夹具均在测试后清理。
- 清理后基线：`exam=44`、`exam_record=48`、`answer_record=220`、`sys_user=3`。
- 不修改表结构，不删除既有正式演示记录。
