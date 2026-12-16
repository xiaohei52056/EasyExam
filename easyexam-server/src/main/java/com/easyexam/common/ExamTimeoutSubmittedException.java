package com.easyexam.common;

/**
 * 超时自动交卷后返回 409 的专用业务异常。
 * <p>A2-5：start/paper/saveAnswers 在事务内触发超时交卷后需要抛出 409，
 * 同时必须提交交卷结果（TIMEOUT_SUBMITTED、成绩与答题快照），
 * 因此这些方法声明 noRollbackFor 本异常，避免自动交卷被事务回滚。</p>
 */
public class ExamTimeoutSubmittedException extends BusinessException {

    public ExamTimeoutSubmittedException(int code, String message) {
        super(code, message);
    }
}