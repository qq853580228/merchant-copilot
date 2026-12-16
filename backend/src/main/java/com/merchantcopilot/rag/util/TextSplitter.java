package com.merchantcopilot.rag.util;

import java.util.ArrayList;
import java.util.List;

/** 文本切片与 token 估算（无外部依赖的近似算法） */
public final class TextSplitter {

    private TextSplitter() {
    }

    /** 按字符窗口切片并保留重叠，避免语义在边界被切断 */
    public static List<String> split(String text, int chunkSize, int overlap) {
        List<String> chunks = new ArrayList<>();
        if (text == null || text.isBlank()) {
            return chunks;
        }
        int size = Math.max(1, chunkSize);
        int step = Math.max(1, size - Math.max(0, overlap));
        for (int start = 0; start < text.length(); start += step) {
            int end = Math.min(text.length(), start + size);
            String piece = text.substring(start, end).strip();
            if (!piece.isEmpty()) {
                chunks.add(piece);
            }
            if (end == text.length()) {
                break;
            }
        }
        return chunks;
    }

    /** 近似 token 数：CJK 每字 1 token，其余按 4 字符 1 token */
    public static int estimateTokens(String text) {
        if (text == null || text.isEmpty()) {
            return 0;
        }
        int cjk = 0;
        int other = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.UnicodeScript.of(c) == Character.UnicodeScript.HAN) {
                cjk++;
            } else {
                other++;
            }
        }
        return cjk + (other + 3) / 4;
    }
}