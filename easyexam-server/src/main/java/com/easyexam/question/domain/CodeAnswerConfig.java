package com.easyexam.question.domain;

import java.util.List;

/**
 * 编程题 answerConfig（version=1）。V1.1 只做代码文本提交与人工阅卷，不执行学生代码。
 */
public record CodeAnswerConfig(
        int version,
        List<CodeLanguage> languages,
        String starterCode,
        List<IoExample> ioExamples,
        String referenceAnswer,
        String rubric
) {

    public CodeAnswerConfig {
        languages = List.copyOf(languages);
        ioExamples = List.copyOf(ioExamples);
    }

    public enum CodeLanguage {
        JAVA,
        PYTHON,
        C,
        CPP,
        JAVASCRIPT
    }

    public record IoExample(
            String input,
            String output,
            String explanation
    ) {
    }
}