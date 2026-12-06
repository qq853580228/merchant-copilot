package com.merchantcopilot.ai;

import com.merchantcopilot.model.MessageRole;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

@Component
@ConditionalOnProperty(name = "spring.ai.model.chat", havingValue = "none", matchIfMissing = true)
public class DemoChatModelClient implements ChatModelClient {

    private static final int CHUNK_CODE_POINTS = 12;

    @Override
    public String modelName() {
        return "demo-merchant-copilot";
    }

    @Override
    public Flux<ModelChunk> stream(List<ModelMessage> messages) {
        String topic = messages.stream()
                .filter(message -> message.role() == MessageRole.USER)
                .reduce((first, second) -> second)
                .map(message -> abbreviate(message.content().replaceAll("\\s+", " "), 40))
                .orElse("店铺经营");
        String answer = """
                ### 经营摘要（演示）

                你关注的是“%s”。以下是演示建议，不代表任何真实店铺数据；接入真实模型后，也应先核实后台数据再下结论。

                | 方向 | 可执行动作 | 建议观察指标 |
                | --- | --- | --- |
                | 商品 | 找出高曝光低转化商品，检查主图、价格与评价 | 点击率、加购率、转化率 |
                | 营销 | 对活动前后同口径数据做对照，避免只看成交额 | ROI、客单价、退款率 |
                | 服务 | 汇总差评与退款原因，优先处理高频问题 | 响应时长、差评率、复购率 |

                **下一步：**先确定一个经营目标和统计周期，再补充真实的订单、流量与售后数据。我可以据此把建议细化为每日检查清单。
                """.formatted(topic);
        int promptTokens = estimateTokens(messages.stream().map(ModelMessage::content).reduce("", String::concat));
        int completionTokens = estimateTokens(answer);
        return Flux.fromIterable(split(answer))
                .delayElements(Duration.ofMillis(15))
                .map(ModelChunk::content)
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
