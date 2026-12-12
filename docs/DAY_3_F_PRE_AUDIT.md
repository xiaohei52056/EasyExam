# Day 3-F 执行前基线审计

## 1. 审计结论

| 项 | 结果 |
|---|---|
| 分支 | `main` |
| HEAD | `20b3b03d41df7aa8d1bec99c5f4ceaf0923d2261` |
| 代码基线 | `c5dc4fd` 已包含在 HEAD |
| 文档基线 | `20b3b03` 已包含在 HEAD |
| 工作区 | clean |
| 审计时状态 | **仅审计，未修改代码、数据库或配置** |

Day 2、D3-A、D3-B、D3-C、D3-D 的代码、测试脚本和证据均已在仓库中。当前 8080 后端仍在运行，MySQL 3306 正常，微信开发者工具 20000 / 自动化 9420 可用。

## 2. 环境基线

| 项 | 实际值 |
|---|---|
| 操作系统 | Windows |
| JDK | Temurin 21.0.13.1，`D:\jdk21` |
| Java 编译目标 | 17 |
| Maven | 3.9.16 |
| Node.js / npm | 22.23.2 / 10.9.8 |
| MySQL | 8.0.39 |
| Git | 2.50.1.windows.1 |
| 时区 | `Asia/Shanghai`，`Clock.system(APP_ZONE)` |
| JSON 时间格式 | `yyyy-MM-dd HH:mm:ss` |
| 数据库 `submit_time` | `DATETIME NULL`，精度 0 秒 |

## 3. 重复交卷链路

### 3.1 代码位置

| 位置 | 作用 |
|---|---|
| `StudentExamController.submit()` | `POST /api/student/exam-records/{recordId}/submit` |
| `StudentExamService.submit()` | 获取行锁、判断是否已交卷、调用阅卷 |
| `StudentExamService.gradeAndSubmit()` | 计算逐题得分、写答题记录、写状态/交卷时间/汇总 |
| `StudentExamService.result()` | 未交卷且超时时自动阅卷 |
| `StudentExamService.saveAnswers()` | 超时保存时自动阅卷 |
| `StudentExamService.history()` | 历史列表前自动处理已超时进行中记录 |
| `StudentExamService.getRecordForUpdate()` | `SELECT ... FOR UPDATE` 行锁 |

### 3.2 当前实现

```java
@Transactional
public StudentResult submit(Long recordId) {
    LoginUser student = requireStudent();
    ExamRecord record = getRecordForUpdate(recordId, student.id());
    if (isSubmitted(record)) {
        return toResult(record);
    }
    LocalDateTime now = LocalDateTime.now(clock);
    gradeAndSubmit(record, now, now.isAfter(record.getDeadline()));
    return toResult(record);
}
```

`gradeAndSubmit()` 末尾：

```java
record.setStatus(timeout ? TIMEOUT_SUBMITTED : SUBMITTED);
record.setSubmitTime(now);
...
examRecordMapper.updateById(record);
```

重复提交分支直接 `return toResult(record)`，不会再次阅卷，也不会再次写 `submit_time`。因此“重复提交更新实体”不是根因。

### 3.3 事务与并发

- `submit()` 使用 `@Transactional`。
- `getRecordForUpdate()` 使用 `FOR UPDATE`。
- 同一记录的并发提交会被数据库行锁串行化：第一个事务完成交卷，第二个事务拿到锁后看到 `SUBMITTED`/`TIMEOUT_SUBMITTED`，直接返回结果。
- 当前没有发现并发重复评分路径。
- 需要用真实并发 HTTP 验证，而不能只依赖单线程单测。

## 4. 时间精度根因

### 4.1 根因链

1. `LocalDateTime.now(clock)` 包含纳秒。
2. `record.setSubmitTime(now)` 把纳秒写入实体。
3. `examRecordMapper.updateById(record)` 写入 MySQL `DATETIME(0)`。
4. MySQL 对小数秒进行四舍五入，可能把 `18:35:50.7` 存成 `18:35:51`。
5. 首次交卷响应由同一实体序列化，Jackson 使用 `yyyy-MM-dd HH:mm:ss`，把 `18:35:50.7` 截断显示为 `18:35:50`。
6. 重复提交重新从数据库读取记录，读到 `18:35:51`，返回给客户端。
7. 客户端看到首次 `18:35:50`、重复 `18:35:51`，差 1 秒；成绩和状态不变。

### 4.2 现有真实数据观察

数据库当前可看到三条历史记录：

```text
id=66 exam=43 status=SUBMITTED submit_time=2026-12-12 17:01:37 updated_at=2026-12-12 17:01:36 score=45.00
id=67 exam=44 status=SUBMITTED submit_time=2026-12-12 17:01:54 updated_at=2026-12-12 17:01:53 score=45.00
id=91 exam=53 status=SUBMITTED submit_time=2026-12-12 18:35:51 updated_at=2026-12-12 18:35:50 score=45.00
```

注意：`updated_at` 是实体加载时的旧值，MyBatis-Plus `updateById` 会把该旧值写回，因此 `submit_time` 比 `updated_at` 晚 1 秒只能说明“插入后约 1 秒才交卷”，**不能单独证明 MySQL 四舍五入**。真正的直接证据是同一记录两次 HTTP 响应的差异：

Day 2 回归证据 `docs/evidence/day3d-day2-regression.json`：

```text
exam=53 record=91
score=45 first=2026-12-12 18:35:50 second=2026-12-12 18:35:51
```

首次响应为 `18:35:50`，重复提交读取数据库后为 `18:35:51`，成绩不变。该差异与“纳秒写入、JSON 秒级截断、MySQL DATETIME(0) 四舍五入”的链路一致，且已由 D3-F 的纳秒时钟单测和真实 HTTP/MySQL 幂等测试复核。

### 4.3 为什么不是数据库结构错误

- `DATETIME(0)` 是项目既有设计，不是本阶段引入。
- 业务只需要秒级交卷时间，不需要纳秒。
- 问题在于应用层把带纳秒的时间写入秒级字段，而响应和数据库读取使用了不同精度。
- 最小修复应在应用层统一到秒，无需修改表结构。

## 5. 现有测试覆盖

| 测试 | 现状 |
|---|---|
| `StudentExamTimeoutTest.B6` | 超时后重复交卷，校验状态和分数，**未校验 submitTime 不变** |
| Day 2 `verify-day2f-r2.ps1` | 30 项真实 HTTP，包含重复交卷时间断言；当前 29/30 |
| D3-A/B/C/D 回归 | 均已 PASS，未覆盖重复交卷时间精度 |
| 单测总数 | 42/42，当前无纳秒/秒级一致性测试 |
| 并发测试 | 当前无 |

## 6. 修复方案（审计建议）

采用应用层最小修复：

1. 在 `gradeAndSubmit()` 入口把 `now` 统一截断到秒：
   `now = now.truncatedTo(ChronoUnit.SECONDS);`
2. 用截断后的时间写入 `record.submitTime`。
3. 手动交卷、超时自动交卷、成绩查询自动交卷、保存答案自动交卷、历史自动交卷全部复用同一入口，保证一致。
4. 不修改数据库结构，不修改阅卷算法，不修改重复提交分支，不重新设置 `submit_time`。
5. 首次响应读取同一实体，重复响应读取数据库，两者都应是同一秒级时间。

边界：

- 截止时间比较仍使用原始 `now`，避免截断影响超时判定；只在写交卷时间时截断。
- 不改变 `start_time`/`deadline` 的既有语义。
- 不做“测试里放宽比较”或“只比较成绩”。

## 7. 修复后必须执行的验证

### 7.1 单元测试

- 首次交卷：带纳秒的时钟写入后 `submitTime` 纳秒为 0。
- 立即重复交卷：成绩、状态、交卷时间不变，`updateById` 只调用一次。
- 间隔数秒重复交卷：使用可变时钟前进后重复提交，时间仍不变。
- 多次重复交卷：不新增答题记录，不重复阅卷。
- 并发重复交卷：只产生一次有效交卷结果。
- 超时交卷后重复提交：状态和交卷时间不变。
- 数据库重新读取：响应时间与数据库秒级时间一致。

### 7.2 真实 MySQL/HTTP

- 首次交卷 HTTP 响应。
- 立即重复交卷 HTTP 响应。
- 间隔数秒重复交卷 HTTP 响应。
- 首次和重复后的 `exam_record` 数据库记录。
- 两次数据对比：状态、`submit_time`、总分、正确/错误/未答、答题记录数。
- 并发 5 个请求同时提交：1 个有效交卷结果，其余返回同一结果；答题记录不重复。

### 7.3 回归

- Day 2 30/30。
- D3-A 46/46。
- D3-B 57/57。
- D3-C 43/43 HTTP/文件 + 21/21 页面下载。
- D3-D 98/98 HTTP + 42 项后端单测。
- 前端生产构建、关键页面真实运行。

## 8. P1 审计

### 8.1 D3-D 409 页面截图

D3-D 已实现“成绩尚未开放”错误分支，但只做了 HTTP 409 验证，未单独截图。Day 3-F 需用真实小程序和真实 409 响应补截图；如果无法稳定复现，保留 HTTP 证据并标记截图未完成。

### 8.2 CSV 公式注入

现有 `GradeCsvWriter` 已对 `= + - @` 等前缀做防护。Day 3-F 需用真实导出补测：

- `=SUM(1,1)`
- `+SUM(1,1)`
- `-1+2`
- `@SUM(1,1)`
- 前导空格 + `=`
- 前导 Tab + `=`
- 前导换行 + 危险字符
- 可信数字成绩不得被错误转义

若发现缺陷，只做最小修复并重跑 D3-C 全量回归。

### 8.3 500 条以上分批导出

现有 `GradeCsvExportService` 使用 500 条分批。需要用隔离测试数据验证：

- 所有匹配记录导出。
- 无重复、无遗漏。
- 排序正确。
- 不触发 N+1 和不必要 count。
- 测试后清理临时数据。
- 若环境无法完成，标 PARTIAL，不能把“代码有分批”当作压力测试通过。

## 9. 数据库边界

- 不修改 `exam_record`、`answer_record` 表结构。
- 不删除现有考试记录、答题记录、用户。
- 只清理本阶段创建的临时考试、临时账号和临时答题记录。
- 测试前后核对考试记录数、答题记录数、状态、分数、逐题得分、快照和归属关系。
- 现有历史记录 66/67/91 的 1 秒差异保留为审计证据，不 physically 改写历史数据。

## 10. 审计结论

重复交卷时间精度问题的根因已定位在应用层时间精度，不在重复提交分支、不在阅卷算法、不在数据库结构。最小修复应在 `gradeAndSubmit()` 统一截断交卷时间到秒，然后用真实 MySQL、并发 HTTP 和全量 Day 2 / Day 3 回归验证。

**审计完成，可以进入修复。**
