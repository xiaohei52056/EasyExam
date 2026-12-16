package com.easyexam.question.domain;

import java.util.Locale;

import com.easyexam.common.BusinessException;

/**
 * V1.1 支持的七种题型。
 *
 * <p>编码策略：V1.0 已有的 SINGLE / MULTIPLE / JUDGE 原样保留，不改数据库值、不改接口字段；
 * A1-1 新增题型沿用 A0 设计文档的内部编码 FILL / SHORT / MEDIA / CODE，
 * 与产品层面的命名映射如下：</p>
 * <ul>
 *   <li>SINGLE（产品名 SINGLE_CHOICE，单选题）</li>
 *   <li>MULTIPLE（产品名 MULTIPLE_CHOICE，多选题）</li>
 *   <li>JUDGE（产品名 TRUE_FALSE，判断题）</li>
 *   <li>FILL（产品名 FILL_BLANK，填空题）</li>
 *   <li>SHORT（产品名 SHORT_ANSWER，简答题/论述题）</li>
 *   <li>MEDIA（产品名 MULTIMEDIA_RESPONSE，多媒体作答题）</li>
 *   <li>CODE（产品名 PROGRAMMING，编程题）</li>
 * </ul>
 */
public enum QuestionType {

    SINGLE("单选题", "SINGLE_CHOICE", GradingMode.AUTO),
    MULTIPLE("多选题", "MULTIPLE_CHOICE", GradingMode.AUTO),
    JUDGE("判断题", "TRUE_FALSE", GradingMode.AUTO),
    FILL("填空题", "FILL_BLANK", GradingMode.AUTO),
    SHORT("简答题/论述题", "SHORT_ANSWER", GradingMode.MANUAL),
    MEDIA("多媒体作答题", "MULTIMEDIA_RESPONSE", GradingMode.MANUAL),
    CODE("编程题", "PROGRAMMING", GradingMode.MANUAL);

    private final String label;
    private final String productCode;
    private final GradingMode gradingMode;

    QuestionType(String label, String productCode, GradingMode gradingMode) {
        this.label = label;
        this.productCode = productCode;
        this.gradingMode = gradingMode;
    }

    public String getLabel() {
        return label;
    }

    public String getProductCode() {
        return productCode;
    }

    public GradingMode getGradingMode() {
        return gradingMode;
    }

    /**
     * V1.0 的三种客观题：继续使用原有 answer 字段与原有自动判分逻辑。
     */
    public boolean isLegacyObjective() {
        return this == SINGLE || this == MULTIPLE || this == JUDGE;
    }

    public boolean requiresAnswerConfig() {
        return !isLegacyObjective();
    }

    /**
     * 按题型解析请求中的 gradingMode：未传则使用题型默认值；
     * 显式传入时必须与题型绑定的阅卷模式一致，禁止客户端把客观题改成人工或将主观题改成自动。
     */
    public GradingMode resolveGradingMode(String rawMode) {
        if (rawMode == null || rawMode.trim().isEmpty()) {
            return gradingMode;
        }
        GradingMode requested = GradingMode.fromCode(rawMode);
        if (requested != gradingMode) {
            throw new BusinessException(400, "gradingMode 与题型不匹配");
        }
        return requested;
    }

    public static QuestionType fromCode(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new BusinessException(400, "题型不能为空");
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT);
        try {
            return valueOf(normalized);
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(400, "不支持的题型：" + normalized);
        }
    }

    public static QuestionType fromCodeOrNull(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return null;
        }
        try {
            return valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }
}