// lib/memory-injector.ts
// Formats long-term memory entries into injectable prompt text.

import type { MemoryEntry } from "./memory-types";

/**
 * Format long-term memories for prompt injection.
 * The service layer already handles token-budget filtering,
 * so this just formats the selected entries.
 */
export function formatLongTermMemories(memories: MemoryEntry[]): string {
    const diagnostic = (memories as any)?.__vectorDiagnostic;
    if (memories.length === 0 && !diagnostic) return "";

    const lines: string[] = [];
    if (diagnostic) {
        lines.push(`<!-- ${diagnostic} -->`);
    } else {
        lines.push(`<!-- [普通记忆兜底注入 / 共 ${memories.length} 条] -->`);
    }

    for (let i = 0; i < memories.length; i++) {
        const entry = memories[i];
        lines.push(`【记忆档案 #${i + 1}】${entry.content}`);
    }
    return lines.join("\n");
}

export function formatCoreMemories(memories: MemoryEntry[]): string {
    if (memories.length === 0) return "";

    const lines: string[] = [];
    for (const entry of memories) {
        lines.push(`- ${entry.content}`);
    }
    return lines.join("\n");
}
