package com.easyexam.question.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

import com.easyexam.common.BusinessException;

class QuestionTypeTest {

    @Test
    void legacyThreeTypesKeepOriginalCodesAndRemainAutoGraded() {
        assertThat(QuestionType.fromCode("SINGLE")).isEqualTo(QuestionType.SINGLE);
        assertThat(QuestionType.fromCode("multiple")).isEqualTo(QuestionType.MULTIPLE);
        assertThat(QuestionType.fromCode("JUDGE")).isEqualTo(QuestionType.JUDGE);

        assertThat(QuestionType.SINGLE.getGradingMode()).isEqualTo(GradingMode.AUTO);
        assertThat(QuestionType.MULTIPLE.getGradingMode()).isEqualTo(GradingMode.AUTO);
        assertThat(QuestionType.JUDGE.getGradingMode()).isEqualTo(GradingMode.AUTO);

        assertThat(QuestionType.SINGLE.isLegacyObjective()).isTrue();
        assertThat(QuestionType.MULTIPLE.isLegacyObjective()).isTrue();
        assertThat(QuestionType.JUDGE.isLegacyObjective()).isTrue();
        assertThat(QuestionType.SINGLE.getProductCode()).isEqualTo("SINGLE_CHOICE");
        assertThat(QuestionType.MULTIPLE.getProductCode()).isEqualTo("MULTIPLE_CHOICE");
        assertThat(QuestionType.JUDGE.getProductCode()).isEqualTo("TRUE_FALSE");
    }

    @Test
    void newTypesUseA0InternalCodesAndBindExpectedGradingModes() {
        assertThat(QuestionType.fromCode("FILL")).isEqualTo(QuestionType.FILL);
        assertThat(QuestionType.fromCode("SHORT")).isEqualTo(QuestionType.SHORT);
        assertThat(QuestionType.fromCode("MEDIA")).isEqualTo(QuestionType.MEDIA);
        assertThat(QuestionType.fromCode("CODE")).isEqualTo(QuestionType.CODE);

        assertThat(QuestionType.FILL.getGradingMode()).isEqualTo(GradingMode.AUTO);
        assertThat(QuestionType.SHORT.getGradingMode()).isEqualTo(GradingMode.MANUAL);
        assertThat(QuestionType.MEDIA.getGradingMode()).isEqualTo(GradingMode.MANUAL);
        assertThat(QuestionType.CODE.getGradingMode()).isEqualTo(GradingMode.MANUAL);

        assertThat(QuestionType.FILL.isLegacyObjective()).isFalse();
        assertThat(QuestionType.FILL.requiresAnswerConfig()).isTrue();
        assertThat(QuestionType.FILL.getProductCode()).isEqualTo("FILL_BLANK");
        assertThat(QuestionType.SHORT.getProductCode()).isEqualTo("SHORT_ANSWER");
        assertThat(QuestionType.MEDIA.getProductCode()).isEqualTo("MULTIMEDIA_RESPONSE");
        assertThat(QuestionType.CODE.getProductCode()).isEqualTo("PROGRAMMING");
    }

    @Test
    void productLevelAliasesAreNotSilentlyAcceptedAsCodes() {
        assertThat(QuestionType.fromCodeOrNull("FILL_BLANK")).isNull();
        assertThat(QuestionType.fromCodeOrNull("ESSAY")).isNull();
        assertThatThrownBy(() -> QuestionType.fromCode("FILL_BLANK"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("不支持的题型");
        assertThatThrownBy(() -> QuestionType.fromCode("  "))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("题型不能为空");
    }

    @Test
    void resolveGradingModeDefaultsFromTypeAndRejectsMismatch() {
        assertThat(QuestionType.SINGLE.resolveGradingMode(null)).isEqualTo(GradingMode.AUTO);
        assertThat(QuestionType.SHORT.resolveGradingMode("manual")).isEqualTo(GradingMode.MANUAL);
        assertThat(QuestionType.FILL.resolveGradingMode("AUTO")).isEqualTo(GradingMode.AUTO);

        assertThatThrownBy(() -> QuestionType.SINGLE.resolveGradingMode("MANUAL"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("gradingMode 与题型不匹配");
        assertThatThrownBy(() -> QuestionType.SHORT.resolveGradingMode("AUTO"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("gradingMode 与题型不匹配");
        assertThatThrownBy(() -> QuestionType.CODE.resolveGradingMode("HUMAN"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("阅卷模式只能是 AUTO 或 MANUAL");
    }
}