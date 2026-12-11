# Day 2 考试状态与超时交卷证据

采集时间：2026-12-11 18:26:59

说明：未开始/已结束考试通过真实考试接口创建并发布；超时场景仅把测试记录的 `deadline` 调整到过去，随后通过真实学生接口读取与查询成绩，触发服务端自动交卷。

| 检查项 | 预期 | 实际 | 结果 |
|---|---:|---:|---|
| 未开始考试状态 | NOT_STARTED | NOT_STARTED | PASS |
| 未开始考试不能开始 | 409 | 409 | PASS |
| 考试进行中状态 | IN_PROGRESS | IN_PROGRESS | PASS |
| 超时后读取答题页被拒绝 | 409 | 409 | PASS |
| 超时后状态 | TIMEOUT_SUBMITTED | TIMEOUT_SUBMITTED | PASS |
| 超时后总分 | 12 | 12 | PASS |
| 超时后正确数 | 1 | 1 | PASS |
| 超时后错误数 | 2 | 2 | PASS |
| 超时后未答数 | 1 | 1 | PASS |
| 超时后不能重新开始 | 409 | 409 | PASS |
| 已结束考试状态 | ENDED | ENDED | PASS |
| 已结束考试不能开始 | 409 | 409 | PASS |

总体结论：PASS
