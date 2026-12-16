package com.easyexam.question.domain;

import java.util.List;

/**
 * 填空题 answerConfig（version=1）。
 *
 * <p>第一版仅完成结构化配置与服务端校验，不在此阶段实现最终自动判分。</p>
 */
public record FillAnswerConfig(
        int version,
        List<Blank> blanks,
        Scoring scoring,
        WhitespaceMode whitespaceMode
) {

    public FillAnswerConfig {
        blanks = List.copyOf(blanks);
    }

    public enum Scoring {
        /** 全部空正确才得满分，否则 0 分。 */
        ALL_OR_NOTHING,
        /** 按正确空数比例给分。 */
        PER_BLANK
    }

    public enum WhitespaceMode {
        /** 去除首尾空白，并把连续空白折叠为一个半角空格（A0 默认规则）。 */
        TRIM_COLLAPSE,
        /** 仅去除首尾空白。 */
        TRIM,
        /** 保留原始空白，仅做大小写/全半角规则处理。 */
        EXACT
    }

    public record Blank(
            int no,
            List<String> acceptAnswers,
            boolean ignoreCase
    ) {
        public Blank {
            acceptAnswers = List.copyOf(acceptAnswers);
        }
    }
}