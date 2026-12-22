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

    // ── 向量召回诊断追踪 ──
    const diag: string[] = [];

    const embeddingApiConfig = config.vectorRecallEnabled ? resolveAuxiliaryApiConfig("embeddingApiConfigId") : null;
    const modelName = embeddingApiConfig ? resolveEmbeddingModel(embeddingApiConfig) : null;

    if (!config.vectorRecallEnabled) {
        diag.push("【诊断警告】记忆设置中的「向量召回」开关未开启！");
    } else if (!embeddingApiConfig) {
        diag.push("【诊断警告】配置绑定中未找到「向量召回 API」绑定！");
    } else if (!modelName) {
        diag.push(`【诊断警告】所选 API 配置的模型名「${embeddingApiConfig.defaultModel || "空"}」不符合向量模型命名规范！`);
    } else {
        // 完整使用上一轮回复后用户发送的全部消息/小作文，不做任何字符截断
        const targetQuery = currentContext.trim();

        let queryEmbedding: number[] | null = null;
        try {
            queryEmbedding = await generateEmbedding(targetQuery, embeddingApiConfig, { throwOnError: true });
        } catch (err) {
            diag.push(`【诊断警告】在线向量请求失败: ${String(err)}`);
        }

        if (queryEmbedding) {
            const withEmbeddings = longTermEntries.filter(m => m.embedding && m.embedding.length > 0);
            if (withEmbeddings.length === 0) {
                diag.push("【诊断警告】当前角色长期记忆库中 0 条数据含有向量！");
            } else {
                const scored = withEmbeddings.map(entry => ({
                    entry,
                    score: cosineSimilarity(queryEmbedding!, entry.embedding!),
                }));
                scored.sort((a, b) => b.score - a.score);

                const topPicks = scored.slice(0, 4).map(s => s.entry);
                const selected = fillByBudget(topPicks, budget);

                // ── 双轨融合：向量检索出的高相关旧回忆 + 常驻近期长期记忆 ──
                const highMatchPicks = scored.slice(0, 3).map(s => s.entry);
                const timeSorted = [...longTermEntries].sort(
                    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                );

                const combinedList: MemoryEntry[] = [...highMatchPicks];
                const pickedIds = new Set(highMatchPicks.map(m => m.id));
                for (const entry of timeSorted) {
                    if (!pickedIds.has(entry.id)) {
                        combinedList.push(entry);
                        pickedIds.add(entry.id);
                    }
                }
                const selected = fillByBudget(combinedList, budget);

                (selected as any).__vectorDiagnostic = [
                    `[向量双轨融合成功] 完整检索词 Query:\n${targetQuery}`,
                    `[候选相似度 Top 3]: ${scored.slice(0, 3).map(s => `${(s.score * 100).toFixed(1)}%`).join(" | ")}`
                ].join("\n");

                return selected;
            }
        }
    }

    // 兜底（有诊断信息时附带上）
    const fallbackList = totalTokens <= budget
        ? [...longTermEntries]
        : fillByBudget([...longTermEntries].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), budget);

    if (diag.length > 0) {
        (fallbackList as any).__vectorDiagnostic = diag.join("\n");
    }
    return fallbackList;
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
