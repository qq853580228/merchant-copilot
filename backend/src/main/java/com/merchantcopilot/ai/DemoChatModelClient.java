package com.merchantcopilot.ai;

import com.merchantcopilot.model.MessageRole;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

@Component
@ConditionalOnProperty(name = "spring.ai.model.chat", havingValue = "none", matchIfMissing = true)
public class DemoChatModelClient implements ChatModelClient {

    private static final int CHUNK_CODE_POINTS = 12;

    @Override
    public String modelName() {
        return "demo-merchant-copilot";
    }

    @Override
    public boolean supportsModelSelection() {
        return false;
    }

    @Override
    public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
        ModelMessage lastUser = messages.stream()
                .filter(message -> message.role() == MessageRole.USER)
                .reduce((first, second) -> second)
                .orElse(null);
        String topic = lastUser == null ? "店铺经营"
                : abbreviate(lastUser.content().replaceAll("\\s+", " "), 40);
        int imageCount = lastUser == null ? 0 : lastUser.images().size();
        String imageNote = imageCount > 0
                ? "（已收到 " + imageCount + " 张图片，演示模式暂不解析图片内容）"
                : "";
        String answer = """
                ### 经营摘要（演示）

                你关注的是“%s”%s。以下是演示建议，不代表任何真实店铺数据；接入真实模型后，也应先核实后台数据再下结论。

                ```ui
                {"type":"metric","title":"本周经营概览（示例）","items":[{"label":"成交额","value":"¥12,480","delta":"+8.2%%","trend":"up","hint":"对比上周"},{"label":"转化率","value":"3.1%%","delta":"-0.4%%","trend":"down","hint":"需重点关注"},{"label":"退款率","value":"1.8%%","delta":"持平","trend":"flat","hint":"近 7 天"}]}
                ```

                | 方向 | 可执行动作 | 建议观察指标 |
                | --- | --- | --- |
                | 商品 | 找出高曝光低转化商品，检查主图、价格与评价 | 点击率、加购率、转化率 |
                | 营销 | 对活动前后同口径数据做对照，避免只看成交额 | ROI、客单价、退款率 |
                | 服务 | 汇总差评与退款原因，优先处理高频问题 | 响应时长、差评率、复购率 |

                ```ui
                {"type":"chart","title":"近 5 天订单量（示例）","unit":"单","data":[{"label":"周一","value":128},{"label":"周二","value":152},{"label":"周三","value":143},{"label":"周四","value":171},{"label":"周五","value":188}]}
                ```

                ```ui
                {"type":"checklist","title":"今日行动清单","items":[{"text":"找出高曝光低转化商品","checked":false,"hint":"检查主图、价格与评价"},{"text":"对活动前后同口径数据做对照","checked":false,"hint":"避免只看成交额"},{"text":"汇总差评与退款原因","checked":true,"hint":"优先处理高频问题"}]}
                ```

                **下一步：**先确定一个经营目标和统计周期，再补充真实的订单、流量与售后数据。我可以据此把建议细化为每日检查清单。
                """.formatted(topic, imageNote);
        Stream<String> reasoningSteps = Stream.of(
                "先拆解问题：确认商家真正想解决的经营指标与统计周期。",
                "再检查约束：没有真实店铺数据，不能编造结论或虚构数字。",
                "最后组织回答：摘要 → 结构化卡片 → 可执行动作 → 下一步。");
        int promptTokens = estimateTokens(messages.stream().map(ModelMessage::content).reduce("", String::concat));
        int completionTokens = estimateTokens(answer);
        return Flux.fromStream(reasoningSteps)
                .delayElements(Duration.ofMillis(240))
                .map(ModelChunk::reasoning)
                .concatWith(Flux.fromIterable(split(answer))
                        .delayElements(Duration.ofMillis(15))
                        .map(ModelChunk::content))
                .concatWith(Mono.fromSupplier(() -> new ModelChunk("", promptTokens, completionTokens)));
    }

    private static List<String> split(String text) {
        List<String> chunks = new ArrayList<>();
        int offset = 0;
        while (offset < text.length()) {
            int end = text.offsetByCodePoints(offset,
                    Math.min(CHUNK_CODE_POINTS, text.codePointCount(offset, text.length())));
            chunks.add(text.substring(offset, end));
            offset = end;
        }
        return chunks;
    }

    private static int estimateTokens(String text) {
        return Math.max(1, text.codePointCount(0, text.length()) / 2);
    }

    private static String abbreviate(String text, int maxCodePoints) {
        int count = text.codePointCount(0, text.length());
        if (count <= maxCodePoints) {
            return text;
        }
        return text.substring(0, text.offsetByCodePoints(0, maxCodePoints)) + "…";
    }
}
