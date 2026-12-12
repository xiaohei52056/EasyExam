# Day 3-F 运行验收报告

## 1. 结论

**PASS。**

后端可构建并启动；Vue 管理端可生产构建并真实运行；D3-C 成绩页统计图和 CSV 下载通过；D3-D 小程序答题详情页通过；成绩未开放 409 页面完成真实截图。

## 2. 后端运行

| 项 | 结果 |
|---|---|
| `mvn -DskipTests package` | BUILD SUCCESS |
| jar | `easyexam-server-0.1.0-SNAPSHOT.jar` |
| 启动 | 独立 Java 进程，端口 8080 |
| 健康检查 | HTTP 200，`status=UP`，`version=0.3.0-day2` |
| 后端单测 | 44/44 PASS |

实际健康响应：

```json
{"code":0,"message":"OK","data":{"app":"easyexam-server","status":"UP","version":"0.3.0-day2","time":"2026-12-12T19:17:38.035224700+08:00"}}
```

## 3. Vue 管理端

### 3.1 生产构建

```powershell
cd easyexam-web
npm run build
```

结果：

- 2272 modules transformed。
- `dist/index.html` 0.57 kB。
- CSS 372.82 kB（gzip 50.88 kB）。
- JS 1,665.10 kB（gzip 543.89 kB）。
- 构建成功，耗时 3.56 s。
- Vite 警告：主 chunk 超过 500 kB。非阻塞，记录为后续拆包优化项。

### 3.2 真实页面

启动 `http://127.0.0.1:5173` 后执行：

```powershell
node .\scripts\capture-day3c.js
```

结果：**21/21 PASS**。

- 成绩管理页正常加载。
- 统计区与两张 ECharts 图展示。
- 考试选择、学生筛选、成绩列表正常。
- CSV 下载真实触发，文件 243 bytes。
- UTF-8 BOM、固定表头、李同学 100 分。
- 阻断导出接口后页面提示“成绩导出失败，请稍后重试”，列表和按钮状态可恢复。

截图：

- `docs/evidence/day3c-export-page.png`
- `docs/evidence/day3c-export-filtered.png`
- `docs/evidence/day3c-export-error.png`

证据：`docs/evidence/day3f-final-day3c-ui.json`。

## 4. 微信小程序

### 4.1 答题详情

```powershell
node .\scripts\verify-day3d-ui.js 27 student02
```

结果：**phase DONE，10 步，7 张截图**。

- record 27 / student02 / 60 分。
- 历史列表、成绩页、review 页正常。
- Q1 正确、Q2 正确、Q3 多选错误（A,B vs A,B,D）、Q4 正确、Q5 未作答。
- 标准答案、解析、逐题得分展示正常。
- 他人记录显示“无权访问该考试记录，或记录不存在”。

截图：

- `docs/evidence/day3d-login.png`
- `docs/evidence/day3d-history.png`
- `docs/evidence/day3d-result.png`
- `docs/evidence/day3d-review-top.png`
- `docs/evidence/day3d-review-mid.png`
- `docs/evidence/day3d-review-bottom.png`
- `docs/evidence/day3d-review-denied.png`

证据：`docs/evidence/day3f-final-day3d-ui.json`。

### 4.2 成绩未开放 409 页面

使用真实考试和 `exam_record`：状态 `SUBMITTED`、`submit_time=NULL`。接口真实返回 HTTP 409 后，页面显示：

```text
无法查看答题详情
成绩尚未开放，暂不能查看答题详情
```

截图：`docs/evidence/day3f-review-409.png`
证据：`docs/evidence/day3f-ui-409.json`
辅助截图：`docs/evidence/day3f-review-409-result.png`

夹具在截图后已清理；不是静态伪造页面。

## 5. 关键运行路径

| 路径 | 结果 |
|---|---|
| 教师登录 → 成绩管理 | PASS |
| 成绩统计图 | PASS |
| 筛选学生 | PASS |
| 导出 CSV | PASS |
| 学生登录 → 历史考试 | PASS |
| 成绩页 → 查看答题详情 | PASS |
| 他人记录拒绝 | PASS |
| 成绩未开放 409 页面 | PASS |

## 6. 运行边界

- 前端主 chunk 警告未在本阶段拆包，避免扩大范围。
- 小程序为本地开发者工具真实运行，未配置正式微信域名和 HTTPS。
- 409 页面使用隔离夹具；夹具已清理，证据保留。
- 运行验收结束后按任务书停止临时服务。

## 7. 结论

运行时验收通过。没有把静态页面、mock 数据或仅单元测试当作真实运行结果。
