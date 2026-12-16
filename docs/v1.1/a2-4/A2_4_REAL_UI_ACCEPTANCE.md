# 考易通 EasyExam V1.1 / A2-4 真实微信开发者工具 UI 验收报告

> 工具：微信开发者工具 Stable 2.02.2609250（真实模拟器 + `miniprogram-automator`）
> 基础库：3.18.2；AppID：`wxa4c6d651463a521f`
> 后端：真实 Spring Boot `http://127.0.0.1:8080` + 真实 MySQL 8.0.39
> 账号：`a2_4_student`（主验收学生）、`a2_4_other`（动态刷新对照学生）；教师账号仅通过后端 API 驱动真实阅卷/发布状态，**未开发教师阅卷 UI**
> 截图与 JSON 根目录：`docs/evidence/v11-a2-4/ui/`

## 1. 结论

- 主流程 390×844：**PASS 41/41**，29 张截图，布局问题 0（`ui/ui-a2-4.json`）。
- 四档尺寸全部 PASS：390×844（主流程）、375×667、430×932、768×1024；后三档各 **8/8 检查、11 张截图、157 个元素边界检查、layoutIssues 0**。
- 所有页面数据来自真实后端接口（`result` / `history` / `review` / `examDetail` / `files`），无模拟成绩、无静态替换数据。

## 2. 主流程（390×844）验收步骤与结果

运行时探测：`model=iPhone 12/13 (Pro)`、`screenWidth=390`、`screenHeight=844`、`pixelRatio=3`、`SDKVersion=3.18.2`、`window 390×753`、`statusBarHeight=47`。

| 序号 | 操作与断言 | 结果 | 截图 |
|---|---|---|---|
| 1 | 真实 UI 登录 `a2_4_student` 成功进入首页；首页存在学习中心快捷入口 `#quick-learning` | PASS | — |
| 2 | 进入学习中心/成绩中心：真实 `history` 返回 5 条 A/B/G/C/D（709、708、707、706、705），未交卷 U(710) 不出现 | PASS | `01-learning-center-top.png`、`02-learning-center-scores.png` |
| 3 | A/D 已发布显示真实分数（30、75.5）；B/G/C 未发布不显示分数（空字符串而非 0）；状态区分待阅卷/阅卷中/待发布；未发布操作入口为“查看处理进度” | PASS | `02-learning-center-scores.png` |
| 4 | 点击 B(706) 进入结果页：显示“等待教师阅卷”，无总分/满分/正确题数，无答题详情/成绩详情入口；DOM 无 `.result-score` / `.result-full`；点击返回成绩中心回到学习中心 | PASS | `03-result-B-waiting-manual.png`、`04-result-B-bottom.png` |
| 5 | 点击 G(707) 进入结果页：显示“阅卷中”，不展示分数与答案入口 | PASS | `05-result-G-grading.png` |
| 6 | 点击 C(708) 进入结果页：显示“阅卷已完成，等待成绩发布”，无总分与人工题得分；DOM 无分数元素 | PASS | `06-result-C-waiting-release.png`、`07-result-C-bottom.png` |
| 7 | 成绩中心点击 A(705) 进入成绩详情：30/30、客观题 30、无人工分项、3 题、含真实考试时间窗；返回成绩中心正确 | PASS | `08-score-detail-A-pure.png`、`09-score-detail-A-bottom.png` |
| 8 | 直接 reLaunch D(709) 结果页：75.5/90、已发布、后端提供正确题数 4，含人工题说明，提供答题详情/成绩详情入口 | PASS | `10-result-D-published.png`、`11-result-D-published-bottom.png` |
| 9 | 从结果页进入 D 成绩详情：总分 75.5/满分 90、客观 30、人工 45.5、7 题、正确 4/错误 3/未作答 0，均取后端字段；原生 `navigateBack` 回结果页重新加载仍 75.5/90 | PASS | `12-score-detail-D-mixed.png`、`13-score-detail-D-bottom.png` |
| 10 | 进入 D 历史答题详情：概览 75.5/90、人工题得分 45.5、答对 4/答错 3/未作答 0、7 题、已发布；七题型顺序 SINGLE, MULTIPLE, JUDGE, FILL, SHORT, MEDIA, CODE | PASS | `14-review-D-top.png` |
| 11 | SINGLE：4 选项、我的选择 A / 标准答案 A、10/10、正确、解析可见 | PASS | `15-review-01-single.png` |
| 12 | MULTIPLE：4 选项、我的选择 A,C / 标准答案 A,C、10/10、正确 | PASS | `16-review-02-multiple.png` |
| 13 | JUDGE：正确/错误 2 选项、我的答案 正确 / 标准答案 正确、10/10、正确 | PASS | `17-review-03-judge.png` |
| 14 | FILL：2 空逐空对应，Tomcat 正确 / 8081 错误；标准答案 Spring Boot 与 8080；0/10 | PASS | `18-review-04-fill.png` |
| 15 | SHORT：保留换行缩进的主观答案、人工 12.5/15、教师评语“要点完整，表述清晰（A2-4 验收）”、状态错误、参考要点/解析含后端返回的 `SECRET_SHORT_REF_A24` | PASS | `19-review-05-short.png` |
| 16 | MEDIA：文字说明、已绑定 1 个图片附件元数据（`f_6c95f74660f04b868ad7e112cd0c6ee4`、`a2-4-media-状态D.png`、image/png、31 B，无物理路径）、人工 15/15、评语“附件已核验，说明完整（A2-4 验收）” | PASS | `20-review-06-media.png`、`22-review-media-attachments-before.png` |
| 17 | CODE：提交代码文本保留换行与 4 空格缩进、语言 Python、不执行声明、人工 18/20、评语“实现正确，缩进规范（A2-4 验收）”、状态错误 | PASS | `21-review-07-code.png` |
| 18 | MEDIA 附件真实下载：初始按钮“下载查看”→点击后生成小程序本地临时路径、状态“已下载”、无错误；读取临时文件 base64 与后端 31 字节（PNG 头 + `A2-4 png 状态D-911268`）完全一致 | PASS | `22-review-media-attachments-before.png`、`23-review-media-downloaded.png` |
| 19 | 历史答题详情点击返回成绩中心回到学习中心 | PASS | — |
| 20 | 未发布 C(708) 的 review 真实接口 409：整页阻断“成绩尚未开放”，`review=null`，页面不渲染任何题目/答案/评语；返回成绩中心正确 | PASS | `24-review-blocked-409.png` |

> 说明：MEDIA 夹具是后端按上传流程保存的合成 31 字节 PNG 头+文本数据（用于验收附件绑定、鉴权下载与字节一致性），<image> 内联预览区不可解码为真实图像，但下载路径、按钮状态、字节校验均通过；见 `A2_4_LIMITATIONS.md`。

## 3. 动态刷新（真实后端状态推进 + 小程序重新进入）

使用对照学生 `a2_4_other` 的独立考试记录 **recordId=711 / examId=323**（不修改主验收学生 A/B/G/C/D 夹具）：

1. 初始：通过 `a2_4_other` 真实作答七题型（含 `uploadTempImage` 真实 multipart 上传 PNG 临时附件）并交卷，后端 `PENDING_MANUAL/NOT_READY`、`totalScore=null`；小程序打开结果页显示“等待教师阅卷”且无分数（`25-dynamic-result-pending.png`），断言 PASS。
2. 教师 API 对 SHORT(286)/MEDIA(287)/CODE(288) 逐题评分：286、287 → `GRADING/NOT_READY`，288 后 → `COMPLETED/READY`；真实 HTTP 复核 READY 未发布时 `review=409`、`result.totalScore=null`。
3. 小程序 reLaunch 同一结果页（不依赖客户端缓存）：刷新为“阅卷已完成，等待成绩发布 / 待发布”，不展示总分与评语，DOM 无分数（`26-dynamic-reenter-ready.png`），断言 PASS。
4. 教师 API 发布成绩：后端 `COMPLETED/PUBLISHED`、总分 75.5；小程序 reLaunch 同一结果页刷新为“已发布 75.5/90”，不再显示旧待发布状态（`27-dynamic-reenter-published.png`），断言 PASS。
5. 进入成绩详情：75.5/90、客观 30、人工 45.5、7 题（`28-dynamic-score-detail-published.png`）；返回其他学生成绩中心重新加载后该记录显示已发布 75.5（`29-dynamic-learning-center-published.png`），断言 PASS。

证据：`ui/ui-a2-4.json` 的 `checks` 33–40、`dynamicReentry` 字段（含各阶段后端响应与页面 `showScoreInDom=false/true` 记录；证据中的临时令牌字段已脱敏，不含凭据）。

## 4. 四档尺寸验收

| 尺寸 | 模拟器设备（运行时探测） | 逻辑窗口 | dpr | 检查 | 截图 | 边界检查 | 结果 | 证据 |
|---|---|---|---|---|---|---|---|---|
| 375×667 | Mac 13-inch and below | 375×599，statusBar 20 | 2 | 8/8 PASS | 11 | 157 元素，0 溢出/裁切 | PASS | `ui/ui-size-375x667.json`、`ui/375x667/` |
| 390×844 | iPhone 12/13 (Pro) | 390×753，statusBar 47 | 3 | 41/41 PASS（主流程含边界检查） | 29 | 0 layoutIssues | PASS | `ui/ui-a2-4.json`、`ui/*.png` |
| 430×932 | iPhone 14/15 Pro Max | 430×834，statusBar 54 | 3 | 8/8 PASS | 11 | 157 元素，0 溢出/裁切 | PASS | `ui/ui-size-430x932.json`、`ui/430x932/` |
| 768×1024 | A2-1 768x1024（自定义平板） | 768×956，statusBar 20 | 2 | 8/8 PASS | 11 | 157 元素，0 溢出/裁切 | PASS | `ui/ui-size-768x1024.json`、`ui/768x1024/` |

三档尺寸脚本共同检查项（8 项）：

1. 真实模拟器运行时尺寸匹配目标；
2. 成绩中心加载 5 条真实记录；
3. 待阅卷结果页不展示分数；
4. 待发布结果页不展示分数；
5. 已发布结果页展示 75.5 / 90；
6. 成绩详情展示后端真实总分/分项；
7. 历史答题详情七题型数据就绪；
8. 全页面布局边界检查无横向溢出/裁切（检查元素 157 个，layoutIssues 0）。

每档保存 11 张截图（`375x667/`、`430x932/`、`768x1024/` 同名）：`01-learning-center-scores.png`、`02-result-waiting.png`、`03-result-waiting-bottom.png`、`04-result-ready.png`、`05-result-published.png`、`06-result-published-bottom.png`、`07-score-detail-published.png`、`08-score-detail-bottom.png`、`09-review-top.png`、`10-review-media.png`、`11-review-code.png`。

## 5. 真实 UI 执行方式

- 启动后端（8080）与微信开发者工具项目 `easyexam-miniprogram`，执行 `cli.bat auto --project ... --auto-port 9420` 启动自动化；脚本经 `miniprogram-automator` 连接 `ws://127.0.0.1:9420`。
- 主流程脚本：`node scripts/verify-v11-a2-4-ui.js`（390×844 设备）。
- 尺寸脚本：`node scripts/verify-v11-a2-4-ui-size.js <W> <H>`；脚本按 `mp.systemInfo()` 实际宽高校验设备匹配后才截图与断言，不以外部分辨率伪造。
- 设备切换：375×667（index 9）与 430×932（index 3）由 `scripts/switch-wechat-devtools-device.js` 修改微信开发者工具本地设备存储并重启 IDE 后验证；768×1024 为开发者工具自定义设备 `A2-1 768x1024`，需退出 IDE 后重新打开，在模拟器底部“机型”菜单中选择该项，再启动 `cli.bat auto` 会话后运行（直接手改本地存储会被 IDE 回退为默认设备；选择后运行时探测为 `A2-1 768x1024`，screen 768×1024）。
- 每次脚本重入页面使用 `reLaunch` / 原生返回，验证 `onShow` 重新请求后端；按钮防重与错误分支由自动化脚本用桩/真实状态覆盖（详见 `automated-results.json` 与 `A2_4_TEST_REPORT.md`）。

## 6. 截图与证据清单

- `ui/ui-a2-4.json`：主流程 41 检查、29 截图记录、runtime、fixtures、布局问题列表（空）、dynamicReentry 全记录。
- `ui/ui-size-375x667.json`、`ui/ui-size-430x932.json`、`ui/ui-size-768x1024.json`：三档尺寸 8 检查、11 截图记录、157 元素边界结果（0 问题）。
- `ui/01-…png` ~ `ui/29-…png`：主流程 29 张截图（覆盖登录后成绩中心、待阅卷、阅卷中、待发布、已发布、纯客观/混合成绩详情、七题型、MEDIA 下载前后、409 阻断、动态刷新 5 张）。
- `ui/375x667/`、`ui/430x932/`、`ui/768x1024/`：每档 11 张，共 33 张尺寸截图。
- 关键 HTTP 证据：`docs/evidence/v11-a2-4/http-a2-4.json`（62 项断言与请求/响应/状态码/字段证据）。
- 所有 UI 截图均来自真实微信开发者工具模拟器 `mp.screenshot()`，未使用合成/拼接截图。