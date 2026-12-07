package com.merchantcopilot.dto;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MessageAttachmentTest {

    private final ObjectMapper mapper = JsonMapper.builder().findAndAddModules().build();

    @Test
    void serializesOnlyMetadataFields() throws Exception {
        MessageAttachment attachment = new MessageAttachment("id-1", "/api/uploads/id-1",
                "sales.csv", "text/csv", 128, MessageAttachment.KIND_DOCUMENT);

        String json = mapper.writeValueAsString(attachment);

        assertThat(json).doesNotContain("\"image\"");
        assertThat(json).doesNotContain("\"document\":");
        assertThat(mapper.readValue(json, MessageAttachment.class)).isEqualTo(attachment);
    }
}
