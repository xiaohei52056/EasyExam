package com.easyexam.student.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.exc.ValueInstantiationException;

class StudentAnswerSaveRequestJsonTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void acceptsAllV11AnswerFields() throws Exception {
        String json = """
                {
                  "answers": [
                    {"questionId": 1, "answer": "A"},
                    {"questionId": 2, "answerJson": {"blanks": [{"no": 1, "value": "Spring"}]}},
                    {"questionId": 3, "answerText": "简答题答案"},
                    {"questionId": 4, "answerText": "说明", "attachmentKeys": ["f_0123456789abcdef0123456789abcdef"]},
                    {"questionId": 5, "answerText": "class Main {}", "answerJson": {"language": "JAVA"}}
                  ]
                }
                """;
        StudentAnswerSaveRequest request = objectMapper.readValue(json, StudentAnswerSaveRequest.class);
        assertEquals(5, request.answers().size());
        assertEquals("A", request.answers().get(0).answer());
        JsonNode blanks = request.answers().get(1).answerJson();
        assertEquals("Spring", blanks.get("blanks").get(0).get("value").asText());
        assertEquals("简答题答案", request.answers().get(2).answerText());
        assertEquals(1, request.answers().get(3).attachmentKeys().size());
        assertEquals("JAVA", request.answers().get(4).answerJson().get("language").asText());
    }

    @Test
    void rejectsUnknownTopLevelField() {
        String json = "{\"answers\":[{\"questionId\":1,\"answer\":\"A\"}],\"score\":100}";
        Exception exception = assertThrows(Exception.class,
                () -> objectMapper.readValue(json, StudentAnswerSaveRequest.class));
        assertTrue(rootCause(exception).getMessage().contains("score"));
    }

    @Test
    void rejectsTeacherControlFieldsOnAnswerItem() {
        String json = "{\"answers\":[{\"questionId\":1,\"answer\":\"A\",\"score\":100}]}";
        Exception exception = assertThrows(Exception.class,
                () -> objectMapper.readValue(json, StudentAnswerSaveRequest.class));
        assertTrue(rootCause(exception).getMessage().contains("score"));
    }

    @Test
    void rejectsCorrectAnswerGradingStatusAndGradedBy() {
        for (String forbidden : new String[]{"correctAnswer", "gradingStatus", "gradedBy", "isCorrect"}) {
            String json = "{\"answers\":[{\"questionId\":1,\"answer\":\"A\",\"" + forbidden + "\":\"x\"}]}";
            Exception exception = assertThrows(Exception.class,
                    () -> objectMapper.readValue(json, StudentAnswerSaveRequest.class));
            assertTrue(rootCause(exception).getMessage().contains(forbidden), forbidden);
        }
    }

    @Test
    void legacyPayloadStillDeserializes() throws Exception {
        StudentAnswerSaveRequest request = objectMapper.readValue(
                "{\"answers\":[{\"questionId\":10,\"answer\":\"A,B\"}]}", StudentAnswerSaveRequest.class);
        StudentAnswerSaveRequest.AnswerItem item = request.answers().get(0);
        assertNotNull(item);
        assertEquals(10L, item.questionId());
        assertEquals("A,B", item.answer());
        assertEquals(null, item.answerText());
        assertEquals(null, item.answerJson());
        assertEquals(null, item.attachmentKeys());
    }

    private Throwable rootCause(Throwable throwable) {
        Throwable current = throwable;
        while (current.getCause() != null && !(current instanceof ValueInstantiationException)) {
            current = current.getCause();
        }
        return current;
    }
}