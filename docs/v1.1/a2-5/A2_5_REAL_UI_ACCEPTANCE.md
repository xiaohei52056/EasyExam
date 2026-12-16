# A2-5 真实微信开发者工具 UI 与四档尺寸验收

## 1. 环境与真实性

| 项 | 值 |
|---|---|
| 工具 | 微信开发者工具 Stable 2.02.2609250 |
| 小程序项目 | `D:\vibe coding\EasyExam\easyexam-miniprogram`（原生 WXML/WXSS/JS） |
| 自动化协议 | `miniprogram-automator` 连接本机 DevTools 自动化端口 9420 |
| 后端 | 本地 8080 真实 Spring Boot（含 A2-5 超时事务修复）+ MySQL `easyexam` + JWT |
| 设备切换 | 通过 DevTools 模拟器底部原生「机型」菜单实际选中；直接修改 `WeappLocalData/localstorage_*.json` 会被 IDE 启动回退为默认 390×844，未作为验收依据 |
| 运行时校验 | 每个尺寸脚本首先断言 `mp.systemInfo()` 的 `screenWidth/screenHeight/model/pixelRatio/SDKVersion` 与目标尺寸一致，不符即 FAIL，避免「截图尺寸对但运行时是另一档」假通过 |

## 2. 证据总览

| 尺寸 | 设备 | 检查 | 截图 | 版面边界审计 | 结果文件 |
|---|---|---|---|---|---|
| 390×844（主流程） | iPhone 12/13 (Pro)，dpr 3 | 20/20 PASS | 9 张（01–09） | `layoutIssues: []`（0） | `ui/ui-a2-5.json` |
| 375×667 | Mac 13-inch and below，dpr 2 | 6/6 PASS | 2 张 | 答题页 7 元素 / 答题卡 12 元素，0 问题 | `ui/ui-size-375x667.json` |
| 430×932 | iPhone 14/15 Pro Max，dpr 3 | 6/6 PASS | 2 张 | 答题页 8 元素 / 答题卡 12 元素，0 问题 | `ui/ui-size-430x932.json` |
| 768×1024 | A2-1 768x1024（自定义平板），dpr 2 | 6/6 PASS | 2 张 | 答题页 8 元素 / 答题卡 12 元素，0 问题 | `ui/ui-size-768x1024.json` |

所有尺寸均校验 `windowInfo.windowWidth/windowHeight/statusBarHeight/pixelRatio` 与模拟器运行时一致。

## 3. 主流程（390×844，20 项）

夹具：`examId=532`，`recordId=761`（student01），`timeoutRecordId=762`（student02，短时限 11 秒）；夹具快照归档于 `ui/ui-fixtures-main-390x844.json` 与 `ui/ui-a2-5.json.fixtures`。

执行顺序与截图：

| # | 步骤 | 断言要点 | 截图 |
|---|---|---|---|
| 1 | 运行时尺寸校验 | `screenWidth=390`、`screenHeight=844`、dpr 3、SDK 3.18.2 | — |
| 2 | 真实登录 student01 | 进入首页 | — |
| 3–7 | 进入答题页恢复 | 七题型全部恢复；SINGLE 服务端答案 A 显示已作答；FILL 单空作答为「部分作答」；MEDIA 恢复 1 个 `bound` 附件；首屏无横向溢出 | `01-answer-restored.png` |
| 8 | 点击题头标记 | `marked=true`，答案与已保存计数不变 | `02-question-marked.png` |
| 9 | 修改 SINGLE 为 B | 自动保存后服务端确认 B，答题卡显示已作答 | — |
| 10–11 | 打开答题卡 | 8 个图例项、7 道题；汇总包含已保存/部分作答/未作答/标记；弹层无溢出 | `03-answer-card.png` |
| 12–13 | 答题卡点击题号跳到 FILL | 当前题切到 FILL（部分作答，标记保留），页面无溢出 | `04-jump-fill-partial.png` |
| 14–15 | 进入 MEDIA 题 | 显示服务端已绑定附件（不显示本地路径，不丢附件），无溢出 | `05-media-recovered.png` |
| 16 | 倒计时 | 倒计时按服务端时间偏移持续递减 | — |
| 17–18 | 重新进入首页（模拟小程序重启） | 首页展示「继续未结束的考试」卡片（含剩余时间、已保存题数），卡片无溢出 | `06-home-resume-card.png` |
| 19 | 点击首页继续考试 | 回到答题页；服务端答案优先；本地标记与当前位置恢复 | `07-resumed-answer.png` |
| 20 | 超时倒计时归零 | 跳转结果页；`resultStatus=TIMEOUT_SUBMITTED`；数据库 `exam_record.status=TIMEOUT_SUBMITTED`；无重复记录；初始剩余 11 秒，约 13.0 秒完成 | `08-timeout-countdown.png`、`09-timeout-result.png` |

`ui-a2-5.json.timeoutRecord`：`recordId=762`、`initialRemainingSeconds=11`、`resultStatus=TIMEOUT_SUBMITTED`、`resultStatusLabel="超时交卷"`、`dbStatus=TIMEOUT_SUBMITTED`、`submitTime="2026-12-16 23:37:27"`、`elapsedMs=13034`。

## 4. 三档尺寸复验（375 / 430 / 768，各 6 项）

使用全新夹具 `examId=534`、`recordId=763`（student01 已保存 SINGLE=A、FILL 单空=Tomcat、MEDIA 已绑定附件+说明、SHORT 已保存），`timeoutRecordId=764`（`ui-fixtures.json`）。每档执行相同 6 项：

1. 运行时尺寸与目标一致（含型号/dpr/windowInfo 记录）；
2. 真实登录进入首页；
3. 重新进入答题页恢复七题型、服务端已保存状态（SINGLE=A、FILL=partial、MEDIA 1 bound）与剩余时间 `>0`；
4. 答题页恢复首屏无横向溢出（审计 `.sticky-bar`、`.question-card`、`.restore-banner`、`.q-mark-btn`、`.options-wrap`、`.pager-btn`）；
5. 打开答题卡：8 图例、7 题、汇总含「已保存」；
6. 答题卡弹层无横向溢出（审计 `.card-sheet`、`.card-legend`、`.legend-item`、`.card-grid`、`.card-item`、`.card-sub-text` 等）。

各档截图：

- `ui/375x667/01-answer-restored.png`、`02-answer-card.png`
- `ui/430x932/01-answer-restored.png`、`02-answer-card.png`
- `ui/768x1024/01-answer-restored.png`、`02-answer-card.png`

> 说明：430 与 768 的验收在清理 DevTools 启动缓存回退后，通过原生「机型」菜单选择目标设备完成；脚本首先记录真实 `mp.systemInfo()`，非目标尺寸会立即断言失败，因此证据中的尺寸为运行时真实值。

## 5. 结论

四档真实运行时尺寸全部覆盖：375×667、390×844、430×932、768×1024；主流程演示了「服务端恢复 → 标记 → 修改保存 → 答题卡跳题 → MEDIA 恢复 → 模拟重启首页恢复卡片 → 继续答题 → 超时自动交卷持久化」完整链路，全部检查 PASS，未见横向溢出与阻断性布局问题。