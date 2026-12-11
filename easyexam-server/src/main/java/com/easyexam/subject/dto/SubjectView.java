package com.easyexam.subject.dto;

import java.time.LocalDateTime;

import com.easyexam.subject.entity.Subject;

public record SubjectView(
        Long id,
        String name,
        String code,
        String description,
        Long teacherId,
        Integer status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static SubjectView from(Subject subject) {
        return new SubjectView(
                subject.getId(),
                subject.getName(),
                subject.getCode(),
                subject.getDescription(),
                subject.getTeacherId(),
                subject.getStatus(),
                subject.getCreatedAt(),
                subject.getUpdatedAt()
        );
    }
}
