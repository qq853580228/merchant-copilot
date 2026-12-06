package com.merchantcopilot.model;

public enum MessageStatus {
    STREAMING("streaming"),
    DONE("done"),
    STOPPED("stopped"),
    ERROR("error");

    private final String value;

    MessageStatus(String value) {
        this.value = value;
    }

    public String getValue() {
        return value;
    }

    public static MessageStatus fromValue(String value) {
        for (MessageStatus status : values()) {
            if (status.value.equalsIgnoreCase(value)) {
                return status;
            }
        }
        throw new IllegalArgumentException("Unknown message status: " + value);
    }
}
