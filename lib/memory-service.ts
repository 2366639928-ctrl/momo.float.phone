// lib/memory-service.ts
// High-level memory orchestration: retrieve long-term memories for prompt injection.

import type { MemoryConfig, MemoryEntry } from "./memory-types";
import { loadMemoryEntriesByType } from "./memory-storage";
import { resolveAuxiliaryApiConfig } from "./settings-storage";
import { generateEmbedding, resolveEmbeddingModel, cosineSimilarity } from "./memory-embedding";
import { estimateTokens } from "./token-counter";

/**
 * Retrieve relevant long-term memories for prompt injection.
 * Strategy:
 *   1. Total tokens <= longTermTokenBudget → return all
 *   2. Over budget + embedding API configured → vector-rank, fill until budget
 *   3. Over budget + no embedding → time-sorted (newest first), fill until budget
 * Embedding API is resolved from auxiliary binding (global, not per-character).
 */
export async function retrieveMemoriesForPrompt(
    characterId: string,
    currentContext: string,
    config: MemoryConfig
): Promise<MemoryEntry[]> {
    const longTermEntries = await loadMemoryEntriesByType(characterId, "long_term");
    if (longTermEntries.length === 0 || !currentContext.trim()) return [];

    const budget = config.longTermTokenBudget;

    // Calculate total tokens for all entries
    let totalTokens = 0;
    for (const entry of longTermEntries) {
        totalTokens += estimateTokens(entry.content) + 4;
    }

    // Strategy 1: 精准向量召回 —— 只挑最相关的 Top 1~4 条！
    // 1. 提取检索词：只取当前上下文最新发出的核心语句（避免被过去10条历史杂音稀释向量方向）
    const embeddingApiConfig = config.vectorRecallEnabled ? resolveAuxiliaryApiConfig("embeddingApiConfigId") : null;
    if (embeddingApiConfig && resolveEmbeddingModel(embeddingApiConfig)) {
        const contextLines = currentContext.split("\n").map(l => l.trim()).filter(Boolean);
        // 优先取最新的 1~2 行发言，最长不超过 300 字，保证向量计算靶向极其精准
        const targetQuery = contextLines.slice(-2).join("\n") || currentContext.slice(-300);

        let queryEmbedding: number[] | null = null;
        try {
            queryEmbedding = await generateEmbedding(targetQuery, embeddingApiConfig, { throwOnError: true });
        } catch (err) {
            console.warn("[向量召回] 在线生成检索向量失败:", err);
        }

        if (queryEmbedding) {
            const withEmbeddings = longTermEntries.filter(m => m.embedding && m.embedding.length > 0);
            if (withEmbeddings.length > 0) {
                const scored = withEmbeddings.map(entry => ({
                    entry,
                    score: cosineSimilarity(queryEmbedding!, entry.embedding!),
                }));
                scored.sort((a, b) => b.score - a.score);

                const topPicks = scored.slice(0, 4).map(s => s.entry);
                const selected = fillByBudget(topPicks, budget);

                console.groupCollapsed(`[向量召回] 命中 ${selected.length} 条记忆 (Query: "${targetQuery.slice(0, 30)}...")`);
                scored.slice(0, 5).forEach((item, idx) => {
                    console.log(`#${idx + 1} [相似度: ${(item.score * 100).toFixed(1)}%]`, item.entry.content);
                });
                console.groupEnd();

                return selected;
            } else {
                console.warn("[向量召回] 当前长期记忆中没有已计算向量的条目");
            }
        }
    }

    // 未启用向量或计算失败时的兜底策略：未超预算返回全部
    if (totalTokens <= budget) {
        return longTermEntries;
    }

    // 预算超限且无向量支持时：按时间倒序（最新优先）填满预算
    const sorted = [...longTermEntries].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return fillByBudget(sorted, budget);
}

export async function retrieveCoreMemoriesForPrompt(
    characterId: string,
    config: MemoryConfig,
): Promise<MemoryEntry[]> {
    const coreEntries = await loadMemoryEntriesByType(characterId, "core");
    if (coreEntries.length === 0) return [];

    const sorted = [...coreEntries].sort((a, b) => {
        const aActive = a.metadata?.active ? 1 : 0;
        const bActive = b.metadata?.active ? 1 : 0;
        if (aActive !== bActive) return bActive - aActive;
        const aDate = String(a.metadata?.eventDate ?? a.updatedAt ?? a.createdAt);
        const bDate = String(b.metadata?.eventDate ?? b.updatedAt ?? b.createdAt);
        return bDate.localeCompare(aDate);
    });

    return fillByBudget(sorted, config.coreMemoryTokenBudget);
}

/** Pick entries in order until token budget is exhausted. */
function fillByBudget(entries: MemoryEntry[], budget: number): MemoryEntry[] {
    const result: MemoryEntry[] = [];
    let used = 0;
    for (const entry of entries) {
        const tokens = estimateTokens(entry.content) + 4;
        if (used + tokens > budget) break;
        result.push(entry);
        used += tokens;
    }
    return result;
}
