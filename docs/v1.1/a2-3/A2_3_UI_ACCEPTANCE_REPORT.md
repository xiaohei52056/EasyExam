# 考易通 EasyExam V1.1 A2-3 真实 UI 验收报告

- 验收环境：Windows 本机真实微信开发者工具（版本 2.02.2609250）+ `miniprogram-automator`（ws 9420）；小程序基础库 3.18.2；项目 `D:\vibe coding\EasyExam\easyexam-miniprogram`；真实后端 `http://127.0.0.1:8080`；MySQL 8.0.39；测试账号 `student01`。
- 验收结论：**PASS**（真实 DevTools 内完成七题型作答、保存、离开恢复、答题卡、MEDIA 上传绑定、CODE 文本输入、交卷待阅卷与四档尺寸视觉检查）。
- 证据目录：`docs/evidence/v11-a2-3/ui/`。

---

## 1. 验收方法与真实性说明

- 所有 UI 操作均在真实微信开发者工具模拟器页面中执行：真实页面路由、真实 `wx.request`/`wx.uploadFile`、真实后端接口、真实 MySQL 数据；自动化通过 `miniprogram-automator` 点击页面选择器/输入事件/按钮。
- 真实截图由 `mp.screenshot()` 生成（PNG），不是手绘或静态拼图。
- **不冒充真机的部分**：
  - 模拟器原生图片/视频/文件选择弹窗无法由 automator 点选；测试用 `mp.mockWxMethod('chooseMedia'/'chooseMessageFile')` 注入已写入模拟器用户目录 `wx.env.USER_DATA_PATH`（`http://usr`）的真实测试文件路径，随后页面真实执行预校验、`wx.uploadFile` 上传到真实后端、保存绑定与恢复。
  - 未在物理手机真机上验证原生选择器、物理软键盘遮挡与真实真机性能。
- 测试用考试/记录：UI 主流程考试 examId=174（title `A2-3 七题型UI验收考试 475144-D`），recordId=**681** 已交卷待阅卷；四档恢复用进行中记录 recordId=**680**（examId=173，七题型全作答含 MEDIA 两附件）；待阅卷结果参考记录 recordId=**677**（examId=171，HTTP 提交）。

---

## 2. 390×844 全流程（27/27 checks PASS，17 张截图）

证据：`ui/ui-flow-390x844.json`（`checks` 27 项全部 PASS，`error=null`；顶层 `status=FLOW_COMPLETE_PENDING_SIZE_CAPTURES` 表示流程脚本完成时四档尺寸采集尚待执行，随后四档已分别采集 PASS）。
运行时：`iPhone 12/13 (Pro)`，`screenWidth=390`、`screenHeight=844`、`pixelRatio=3`、SDKVersion=3.18.2；`recordId=681`。

流程与断言摘要：

1. 详情页展示真实状态“可参加”与“前往考试确认”入口（截图 `01-detail-available.png`）。
2. 确认页展示 7 题、90 分与“确认并开始考试”（`02-confirm-top.png`、`03-confirm-bottom.png`）。
3. 点击确认后真实 `start` 生成 recordId 并进入七题型答题页（`04-answer-single-initial.png`）。
4. SINGLE：4 选项，点击 B 后真实保存到服务器（`05-answer-single-saved.png`）。
5. MULTIPLE：选择 A、C 后真实保存（`06-answer-multiple-saved.png`）。
6. JUDGE：选择“正确”后真实保存（`07-answer-judge-saved.png`）。
7. FILL：渲染 2 个独立空格；只填第 1 空时显示部分填写状态；两空填写后保存并显示全部填写（`08-answer-fill-saved.png`）。
8. SHORT：多行输入后保存，显示长度与人工阅卷说明（`09-answer-short-saved.png`）。
9. MEDIA：渲染文字说明与附件区；显示图片/视频与音频/文档两个选择入口；文档选择入口可点击；两类附件（图片+文档）真实上传并绑定，答题卡计为已作答（`10-answer-media-saved.png`、`11-answer-media-attachments.png`）。
10. CODE：渲染允许的 5 种语言（含 Python）；多行缩进/特殊字符代码真实保存且声明不执行（`12-answer-code-saved.png`）。
11. 答题卡：展示 7 题且全部为已作答状态（`13-answer-card-all-answered.png`）；点击第 4 题跳转并保留两空输入（`14-answer-fill-card-jump.png`）。
12. 离开后重新进入 `pages/answer/answer?recordId=681`：七题型答案与 MEDIA 附件全部从后端恢复，答题卡展示 7 个题号节点（`15-answer-restored-single.png`、`16-answer-restored-code.png`、`17-answer-card-restored.png`）。

---

## 3. 390×844 交卷与待阅卷（5/5 checks PASS，4 张截图）

证据：`ui/ui-submit-390x844.json`；截图：

- `18-answer-submit-zone.png`：底部操作与交卷区域。
- `19-result-pending-top.png`、`20-result-pending-bottom.png`：结果页显示“待阅卷 / 共 7 题 · 成绩尚未发布”；状态行：成绩状态待阅卷、阅卷状态待阅卷、发布状态待发布；`scorePublished=false`、`totalScore=null`、`gradingStatus=PENDING_MANUAL`、`releaseStatus=NOT_READY`；无“查看答题详情”按钮，仅有返回大厅/查看历史。
- `21-history-pending.png`：历史考试中记录 681 显示待阅卷/待发布与说明，`totalScore=null`，不显示虚假 0 分；同时已发布的旧自动判分记录正常显示真实分数。
- 重新进入答题页被后端 409 受控跳转到 `pages/result/result`。

---

## 4. 四档尺寸视觉验收（PASS，56 张截图）

脚本逐档校验真实设备宽高与目标一致后，打开进行中记录 680 逐题答题卡跳转截图，再打开待阅卷记录 681 结果/历史截图；每档执行布局边界检查（横向溢出、元素超出视口、关键按钮/输入框边界）。

| 档位 | 真实设备/运行时 | 截图数 | 布局审计 | 结果 |
|---|---|---|---|---|
| 375×667 | `Mac 13-inch and below`，Dpr 2，screen 375×667，window 375×599 | 14 | layoutIssues 0；4/4 checks PASS | PASS |
| 390×844 | `iPhone 12/13 (Pro)`，Dpr 3，screen 390×844，window 390×753 | 14 | layoutIssues 0；4/4 checks PASS | PASS |
| 430×932 | `iPhone 14/15 Pro Max`，Dpr 3，screen 430×932，window 430×834 | 14 | layoutIssues 0；4/4 checks PASS | PASS |
| 768×1024 | 自定义 `A2-1 768x1024`，Dpr 2，screen 768×1024，window 768×956 | 14 | layoutIssues 0；4/4 checks PASS | PASS |

> 证据 JSON 记录的 PNG 像素尺寸（如 375 档 373×663、390 档 381×823、430 档 306×663、768 档 498×663）为开发者工具按窗口显示比例缩放后的真实截图尺寸；逻辑设备尺寸以每档 `runtime` 的 `screenWidth/screenHeight` 与 `mp` 窗口信息为准。

### 4.1 截图清单（每档目录 `ui/<size>/` 下同名 14 张）

| 序号 | 文件名 | 内容 |
|---|---|---|
| 1 | `01-answer-single.png` | SINGLE：题干、4 选项、已选 B、10 分与自动判分提示 |
| 2 | `02-answer-multiple.png` | MULTIPLE：已选 A、C |
| 3 | `03-answer-judge.png` | JUDGE：正确选中态 |
| 4 | `04-answer-fill.png` | FILL：2 个独立空格、全部填写状态 |
| 5 | `05-answer-short.png` | SHORT：多行文本、字数统计、人工阅卷说明 |
| 6 | `06-answer-media.png` | MEDIA：文字说明、附件入口与配额说明 |
| 7 | `07-answer-code.png` | CODE：5 语言、Python 选中、代码文本与不执行声明 |
| 8 | `08-answer-media-attachments.png` | MEDIA 附件区：图片/文档附件已绑定、可移除、选择入口 |
| 9 | `08b-answer-code-editor.png` | CODE 编辑区：缩进、换行、不执行说明 |
| 10 | `09-answer-card.png` | 答题卡弹层：五态图例、7 题 ✓、当前题角标 |
| 11 | `10-answer-submit-zone.png` | 底部：上一题/答题卡/下一题与交卷区 |
| 12 | `11-result-pending-top.png` | 待阅卷结果页：标题、状态、时间，无分数 |
| 13 | `12-result-pending-bottom.png` | 待阅卷结果页底部：说明与返回按钮 |
| 14 | `13-history-pending.png` | 历史记录：待阅卷/待发布，不显示 0 分 |

四档合计 56 张；加上 390×844 流程/交卷 21 张，共 **77 张**真实截图（另有 `ui/390x844/` 与流程根目录截图内容存在重叠，均按独立采集保留）。

### 4.2 人工视觉复核记录

已逐档查看关键真实截图（390：`01/06/07/09`；375：`01/04/09/11/13`；430：`06/07`；768：`01/06/08b/09/11` 等），观察结论：

- 品牌蓝 Hero、白底圆角卡片、浅蓝背景；题型标签/分值/人工与自动提示层级清楚，无后台表格感。
- 375×667 小屏：SINGLE、FILL、结果页标题和状态行显示完整，无横向滚动条；FILL 第二空在首屏下方但页面可纵向滚动，输入区无重叠；结果页说明文字换行正常。
- 390×844：答题卡弹层完整显示五态图例与 7 个题号；MEDIA 附件卡片类别字标、文件名、大小、绿色“已绑定”与“移除”清晰；CODE 语言 chips 与编辑区可读。
- 430×932：大屏留白均衡，MEDIA 文字说明/附件列表同屏信息充足，CODE 5 语言在窄行内自动换行且不截断按钮文字。
- 768×1024：内容区居中、卡片不拉伸铺满，答题卡与结果页排版稳定；无重叠/越界。
- 待阅卷结果页与历史页：均明确显示“待阅卷/待发布”，无分数、无“查看答题详情”入口；旧已发布记录在历史页正常显示真实分数，未出现虚假 0 分。
- 所有档位 `layoutBoundsCheck` 未发现元素超出可视边界（layoutIssues 0）。

---

## 5. 已知限制

- 原生选择器弹窗使用 mock 注入本地测试文件路径（见第 1 节），不宣称真机原生选择器 PASS。
- 未在物理手机上验证软键盘弹起时输入框遮挡；模拟器中通过输入框滚动/页面滚动与四档布局确认输入区不溢出，真机键盘表现标记为待真机验证。
- 768×1024 使用 A2-1 已创建的自定义屏幕 `A2-1 768x1024`（Dpr 2），非实体平板。
- 交卷确认弹窗通过 mock `showModal` 自动确认，真实弹窗点击流程与重复点击/未保存二次确认由页面自动化覆盖。