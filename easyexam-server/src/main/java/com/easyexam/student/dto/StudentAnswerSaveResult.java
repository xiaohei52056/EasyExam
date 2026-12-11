package com.easyexam.student.dto;

import java.time.LocalDateTime;
import java.util.List;

public record StudentAnswerSaveResult(
        Long recordId,
        Integer answeredCount,
        Integer unansweredCount,
        List<StudentSavedAnswer> answers,
        LocalDateTime serverTime
) {
}
