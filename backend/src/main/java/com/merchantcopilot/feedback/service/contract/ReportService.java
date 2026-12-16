package com.merchantcopilot.feedback.service.contract;

import com.merchantcopilot.feedback.dto.ReportRequest;

/** 举报闭环契约；userId 可空（分享页匿名举报） */
public interface ReportService {

    void submit(Long userId, ReportRequest request);
}
