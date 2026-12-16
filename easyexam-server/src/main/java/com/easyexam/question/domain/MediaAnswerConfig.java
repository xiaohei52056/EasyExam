package com.easyexam.question.domain;

import java.util.List;

/**
 * 多媒体作答题 answerConfig（version=1）。
 *
 * <p>maxFileSizeMb 对本配置允许的附件类型一视同仁，且不得超过对应类型的全局上限，
 * 即配置只能收紧、不能放宽服务端全局限制。</p>
 */
public record MediaAnswerConfig(
        int version,
        String instruction,
        List<MediaKind> allowedKinds,
        int maxCount,
        int maxFileSizeMb,
        boolean textRequired,
        int maxTextLength,
        String referenceAnswer,
        String rubric
) {

    public MediaAnswerConfig {
        allowedKinds = List.copyOf(allowedKinds);
    }

    public enum MediaKind {
        IMAGE(5),
        AUDIO(10),
        VIDEO(20),
        DOC(10);

        private final int globalMaxFileSizeMb;

        MediaKind(int globalMaxFileSizeMb) {
            this.globalMaxFileSizeMb = globalMaxFileSizeMb;
        }

        public int getGlobalMaxFileSizeMb() {
            return globalMaxFileSizeMb;
        }
    }
}