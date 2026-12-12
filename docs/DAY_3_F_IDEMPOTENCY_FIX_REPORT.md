# Day 3-F 重复交卷时间精度修复报告

## 1. 结论

**PASS。**

重复交卷 `submit_time` 秒级精度问题已修复。Day 2 核心回归从 29/30 提升到 **30/30**；新增真实 HTTP/MySQL 幂等测试 **18/18 PASS**，覆盖立即重复、间隔 2 秒重复、连续多次、超时重复和 5 路并发重复。数据库结构未变更。

## 2. 问题与根因

### 2.1 现象

同一考试记录首次交卷后立即重复提交：

```text
score=45
first =2026-12-12 18:35:50
second=2026-12-12 18:35:51
```

成绩没有变化，也没有重复阅卷，但交卷时间相差 1 秒。

### 2.2 根因

- `LocalDateTime.now(clock)` 包含纳秒。
- `gradeAndSubmit()` 直接把带纳秒的 `now` 写入 `exam_record.submit_time`。
- MySQL 字段为 `DATETIME(0)`，小数秒四舍五入，可能进位到下一秒。
- 首次响应由同一实体经 Jackson `yyyy-MM-dd HH:mm:ss` 截断为秒。
- 重复提交从数据库重新读取记录，得到四舍五入后的下一秒。
- 重复提交分支 `if (isSubmitted(record)) return toResult(record);` 本身不重新阅卷、不重新写时间，因此问题不在幂等分支，而在首次写库精度。

注意：历史记录的 `updated_at` 是实体加载时的旧值，MyBatis-Plus `updateById` 会写回旧值，不能把 `submit_time > updated_at` 单独当作四舍五入证据。直接证据是同一记录两次 HTTP 响应的秒级差异。

## 3. 修复

### 3.1 生产代码

文件：`easyexam-server/src/main/java/com/easyexam/student/service/StudentExamService.java`

```java
private void gradeAndSubmit(ExamRecord record, LocalDateTime now, boolean timeout) {
    // 数据库 submit_time 是 DATETIME(0)，响应也按秒序列化。
    // 在写入前统一截断，避免首次响应与 MySQL 四舍五入后的重复提交响应差 1 秒。
    now = now.truncatedTo(ChronoUnit.SECONDS);
    ...
}
```

修复点：

- 只在写交卷结果前截断，不改变超时判定所用的原始时间。
- 手动交卷、超时自动交卷、成绩查询自动交卷、历史查询自动交卷全部复用 `gradeAndSubmit()`，覆盖所有入口。
- 重复提交仍直接返回已有结果，不重新阅卷、不重设 `submit_time`。
- 未修改数据库结构、未修改阅卷算法、未修改接口契约。

### 3.2 单元测试

文件：`StudentExamTimeoutTest.java`

新增 B7：

- 可控时钟设置为 `BASE.withNano(987_654_321)`。
- 首次交卷后断言 `submitTime.getNano() == 0`。
- 重复交卷后断言时间与首次完全相同。
- 断言 `updateById` 只调用一次。

后端全量单测：**44/44 PASS**（10 个套件），见 `logs/day3f-mvn-test2.log`。

## 4. 真实 HTTP / MySQL 验证

脚本：`scripts/verify-day3f-idempotency.ps1`
证据：`docs/evidence/day3f-idempotency.json`
结果：**18/18 PASS**

| 场景 | 结果 |
|---|---|
| 首次交卷 | HTTP 200，`SUBMITTED`，45 分，`submitTime=2026-12-12 19:06:40` |
| 立即重复 | HTTP 200，45 分，`19:06:40` |
| 间隔 2 秒重复 | HTTP 200，45 分，`19:06:40` |
| 连续多次重复 | 4 次响应全部 `19:06:40` |
| 数据库首次 | `SUBMITTED|19:06:40|45.00|4|0|0|4` |
| 数据库重复后 | 与首次完全相同 |
| 超时交卷 | `TIMEOUT_SUBMITTED`，45 分，`19:07:48` |
| 超时重复 | 状态、成绩、时间不变，数据库记录完全一致 |
| 5 路并发 | 5 个 HTTP 200，唯一交卷时间 `19:07:50`，全部 45 分 |
| 并发数据库 | `SUBMITTED|19:07:50|45.00|4|0|0|4`，答题记录 4 条 |
| 交卷后修改答案 | HTTP 409 |
| 数据库重新读取 | 与首次响应一致 |

超时场景使用 1 分钟真实考试并等待 65 秒，未修改数据库截止时间。

## 5. 数据清理

幂等测试创建：

- exam 56 / record 98（正常）
- exam 57 / record 99（超时）
- exam 58 / record 100（并发）

证据保存后已清理；清理后基线恢复为 `exam=44`、`exam_record=48`、`answer_record=220`、`sys_user=3`。

## 6. 提交

- `8b2c92d51ba3af990276c340798e572c6e2ca53f` — `fix: ensure idempotent exam submission timestamp`

## 7. 剩余风险

无与本修复相关的 PARTIAL/FAIL。历史 `updated_at` 的元数据差异见 `docs/KNOWN_ISSUES.md`，不影响成绩、幂等或详情判断。
