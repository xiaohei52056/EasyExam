package com.easyexam.student.dto;

public record StudentSavedAnswer(
        Long questionId,
        String selectedAnswer,
        boolean answered
) {
}
