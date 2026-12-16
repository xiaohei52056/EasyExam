# EasyExam V1.1 / A3-0 测试覆盖与真实环境差距审计

- 审计对象：`easyexam-server/src/test`、`easyexam-web/src/**/__tests__`、`scripts/verify-*.{js,ps1}`、`docs/evidence/**`、`docs/v1.1/**` 测试报告与验收文档
- 本阶段新增验证：复跑 Maven 测试、Vitest、Vite build、`check-miniprogram.js`、只读数据库检查、未鉴权本地 HTTP 探测（结果见 `docs/evidence/v11-a3-0/`）
- 结论：**本地功能覆盖较充分（单测/MockMvc/Vitest/真实本地 HTTP/DevTools 模拟器），但真机、公网 HTTPS、真实云存储、生产部署四类证据为空**。不得把模拟器写成真机，不得把本地 HTTP 写成公网部署，不得把 CloudBase 契约写成真实云存储。

## 1. 测试证据分级总表

| 层级 | 已有证据 | 本阶段复核 | 真实度边界 |
|---|---|---|---|
| 后端单元/组件测试（Mockito / MockMvc） | `mvn test`：31 suites / 236 tests / 0 fail / 0 error / 0 skipped | **已复跑 PASS**（2026-12-17） | 无 H2/真实 MySQL 测试配置；Mapper/事务/数据库行为依赖真实 HTTP 阶段补充；高并发/真实 DB 事务不在此层证明 |
| 教师端前端自动化（Vitest + Vue Test Utils） | 3 files / 53 tests（QuestionView 15 项 + 其余表单/错误处理） | **已复跑 PASS**（47.16s） | API 为 mock；不代表真实接口/浏览器渲染；stderr 有 Vue Router 测试环境 warning |
| 小程序静态/语法检查 | `node scripts/check-miniprogram.js` PASS；A2-5 官方编译器 wcc 18/18、wcsc 19/19；A2-5 前端自动化 26/26；A2-4 前端 49/49 | 静态检查 **已复跑 PASS**；其余为既有证据 | Node 端逻辑测试/编译器检查不等于 DevTools 或真机运行 |
| 真实本地 HTTP + 真实本机 MySQL | A2-5 HTTP 63/63；A2-PRE-2 HTTP 79/79；A2-4 HTTP 62/62；A2-3 HTTP 59/59；A2-PRE-1（本地隔离库）；Day 3：D3-A 46/46、D3-B 57/57、D3-C 43/43 + 页面 21/21、D3-D 98/98、Day 2 30/30、幂等 18/18、安全 22/22、DB 一致性 12/12 | 未重跑（按只读审计原则复用既有证据）；A3-0 只做健康探测与只读查询 | 后端为 `127.0.0.1:8080`、数据库为本机 MySQL 8（`easyexam` 或本地隔离库）；不是公网、不是 HTTPS、不是生产库 |
| 真实浏览器（教师端） | A1-3 题库七题型真实浏览器验收（创建/编辑/校验/错误处理）；Day 1 教师端 V1.0 流程验收 | 本阶段未重跑浏览器 E2E，只复跑 Vitest/build | 无 V1.1 教师端“组卷→发布→阅卷→发布成绩”浏览器证据 |
| 微信开发者工具模拟器（真实 UI） | A2-1 五 Tab；A2-2 大厅/详情/确认；A2-3 答题/自动保存；A2-4 成绩四页；A2-5 主流程 20/20、9 截图、四档尺寸（390×844 主流程；375×667、430×932、768×1024 各 6/6、各 2 截图）；A2-5 回归 A2-PRE-1 12/12、A2-PRE-2 79/79、A2-3 HTTP 59/59、A2-4 前端 49/49、A2-4 HTTP 62/62 | 未重跑 DevTools（历史进程仍在 9420，未做新 UI 自动化） | **模拟器不是真机**；A2-5 UI 夹具含合成 PNG 头+文本的 MEDIA 文件；430/768 需通过 DevTools 原生机型菜单选择；手动交卷原生弹窗自动点击历史上为 PARTIAL |
| 真实手机（Android/iOS） | **无** | 未执行 | 不能声称任何真机验证 |
| 公网 / HTTPS 部署 | **无** | 未执行 | 本机 8080 HTTP 探测，不是公网 |
| 真实 CloudBase / COS 读写 | **无**（CloudBase 单测仅 Mock 委托与不可用失败路径） | 未执行 | 不能声称云存储已接通 |
| 生产备份/恢复演练 | A1-1 迁移前备份 + 隔离库 05 回滚一致性验证；Day 3 数据库一致性 12/12 | 只读查询确认当前一致性 | 不是生产级例行备份/异地恢复演练 |
| 性能 / 并发 / 压测 | **无专门负载测试** | 仅 build 体积警告 | 无法证明并发容量/SLA |

## 2. 阶段证据索引（只读引用）

| 阶段 / 主题 | 关键结果 | 证据位置 |
|---|---|---|
| Day 1 | 教师端登录/课程/题库/试卷/考试基础流程 | `scripts/verify-day1.ps1`；Day 1 报告 |
| Day 2 | 学生流程 30/30；重复交卷幂等 18/18；超时与安全 | `docs/DAY_2_FINAL_ACCEPTANCE_REPORT.md` 等 |
| Day 3 | D3-A 46/46、D3-B 57/57、D3-C 43/43 + 21/21、D3-D 98/98、安全 22/22、DB 一致性 12/12 | `docs/DAY_3_FINAL_ACCEPTANCE_REPORT.md` 及各 D3 报告 |
| A1-1 | 05 迁移幂等/回滚/备份验证 | `docs/v1.1/a1-1/ACCEPTANCE.md` |
| A1-2 | 文件存储抽象/本地存储/CloudBase 契约（无真实云客户端） | `docs/v1.1/a1-2/ACCEPTANCE.md` |
| A1-3 | 题库七题型（Vitest 53 / HTTP 35/35 / 浏览器） | `docs/v1.1/a1-3/ACCEPTANCE.md`；`scripts/verify-v11-a1-3.js` |
| A2-PRE-1 | 学生端七题型契约与文件/附件后端、真实 HTTP | `docs/v1.1/a2-pre-1/`；`scripts/verify-v11-a2-pre-1.js` |
| A2-PRE-2 | 人工阅卷/发布后端真实 HTTP 79/79、Maven | `docs/v1.1/a2-pre-2/A2_PRE_2_ACCEPTANCE.md`；`scripts/verify-v11-a2-pre-2-http.js` |
| A2-1 / A2-2 | 五 Tab/首页/日历/大厅/分类/详情/确认 DevTools | `docs/v1.1/a2-1/`、`docs/v1.1/a2-2/`；`docs/evidence/v11-a2-1/` 等 |
| A2-3 | 七题型答题、自动保存、HTTP 59/59、前端 49/49 | `docs/v1.1/a2-3/`；`scripts/verify-v11-a2-3.js` |
| A2-4 | 成绩四页、HTTP 62/62、前端 49/49、四档尺寸 | `docs/v1.1/a2-4/`；`scripts/verify-v11-a2-4*.js` |
| A2-5 | 答题卡/恢复/超时修复；前端 26/26、HTTP 63/63、Maven 236、DevTools 20/20、四档尺寸、官方编译器通过；旧 A2-3 脚本 23/36（13 项旧契约过时，已说明） | `docs/v1.1/a2-5/A2_5_FINAL_ACCEPTANCE.md`；`docs/evidence/v11-a2-5/`（37 文件） |
| A3-0 | 复跑 Maven 236、Vitest 53、build、静态检查、只读 DB 快照、未鉴权探测 | `docs/evidence/v11-a3-0/` |

## 3. 关键覆盖缺口（按接口/流程）

1. **教师人工阅卷 UI**：无任何浏览器/DOM/交互测试；因为页面未开发。后端 `/api/grading/exams`、`grade`、`release`、`release-results`、`attachments` 只有单测/真实 HTTP，不是完整业务演示。
2. **教师端 V1.1 七题型组卷/发布/成绩详情**：无 A1-3 之后的浏览器实测；GradesView/PaperView 的旧三题型标签、旧详情列无测试保护。
3. **端到端一条龙**：没有“教师 UI 创建七题型 → 组卷 → 发布 → 学生端作答 → 教师 UI 阅卷 → 教师 UI 发布 → 学生端查看”的跨端真实 UI 联调证据（当前后端 HTTP 可拼出流程，但不是 UI 自动化）。
4. **真机**：0 条 Android/iOS 真机记录；MEDIA 选择/上传/预览、文档打开、下载 Authorization、弱网、锁屏/杀进程恢复全部未验证；隐私保护指引未做。
5. **公网/HTTPS**：0 条；域名、证书、微信合法域名、跨域、反向代理、history fallback 均未验证。
6. **真实云存储**：0 条；CloudBase Provider 只用 Mock 测过委托/失败；未接真实 SDK/凭证/桶。
7. **手动交卷确认交互**：前端逻辑有自动化，真实 `wx.showModal` 确认按钮自动点击自 Day 2 历史 PARTIAL，A2-5 主流程以超时自动交卷收尾；需在真机/DevTools 人工或自动化补验。
8. **兼容性/性能/稳定性**：无浏览器兼容矩阵、无并发/压测、无后端重启恢复演练、无生产日志/告警验证；Vue 主 chunk >500 kB 警告未处理。

## 4. 本阶段复跑数值与旧结果关系

- 本阶段 `mvn -q test`：31 suites / 236 tests / 0 failures / 0 errors / 0 skipped，与 A2-5 报告一致。
- 本阶段 `npm test`：3 files / 53 tests / 53 passed，与 A1-3 交付一致。
- `npm run build`：成功；JS `1,737.13 kB`/gzip `563.31 kB`，CSS `383.38 kB`/gzip `52.89 kB`；Vite 警告 chunk >500 kB。
- `check-miniprogram.js`：PASS；16 个注册页面。
- 未重新运行 A2-5 真实 HTTP/DevTools/UI 脚本（避免改动开发库与重复采集）；其 2026-12-16 的既有证据作为本阶段审计输入，并已明确其本地/模拟器边界。

## 5. 结论

- 本地自动化+真实本地 HTTP+DevTools 模拟器覆盖足以支撑“核心考试自动题型闭环”的审计判断；但**不足以支撑 V1.1 正式发布结论**。
- A3-1（教师阅卷 UI）与 A3-4（端到端、真机、公网回归）必须补齐上述第 3 节 1–8 项；A3-2/A3-3 完成后再执行真实公网与真实云存储验收。