// lib/memory-types.ts

import type { ContentAppId } from "./settings-types";

export type MemoryEntry = {
    id: string;
    characterId: string;
    sourceApp: ContentAppId;
    type: "long_term" | "core";
    content: string;
    embedding?: number[];
    importance: number;         // 0-1
    createdAt: string;
    updatedAt: string;
    sourceMessageIds?: string[];
    metadata?: Record<string, unknown>;
};

export type MemoryConfig = {
    autoSummarizeEnabled: boolean;          // whether auto-summarization runs after N events
    autoBuildCoreEnabled: boolean;          // whether core memories rebuild after long-term summarization
    vectorRecallEnabled: boolean;           // whether vector embedding recall is used for memory retrieval
    maxLongTermEntries: number;
    summarizationEventInterval: number;     // trigger summarization every N events
    coreSummarizationInterval: number;      // trigger core-memory rebuild every N new long-term memories
    calendarTokenBudget?: number;
    shortTermTokenBudget: number;           // token limit for short-term event log
    coreMemoryTokenBudget: number;          // token limit for injected core memories
    longTermTokenBudget: number;            // token limit for injected long-term memories
    summarizationPrompt: string;            // user-editable prompt template for memory summarization
    coreMemoryPrompt: string;               // user-editable prompt template for core-memory extraction
    vnSummaryPrompt: string;                // user-editable prompt for VN chapter summarization
    shortTermAllowedSources?: {
        chat?: boolean;
        group_chat?: boolean;
        moments?: boolean;
        checkphone?: boolean;
        diary?: boolean;
        xiaohongshu?: boolean;
        interview_magazine?: boolean;
        cocreate?: boolean;
        game?: boolean;
        story?: boolean;
        vn?: boolean;
        adventure?: boolean;
        custom_app?: boolean;
        facing?: boolean;
    };
};

export type MemorySearchResult = {
    entry: MemoryEntry;
    score: number;
};

/**
 * Default summarization prompt template.
 * Placeholders: {{char}}, {{earliest}}, {{latest}}, {{events}}
 */
export const DEFAULT_SUMMARIZATION_PROMPT = `你是一个客观的长期记忆纪实档案员。请根据以下事件记录，提炼一段客观、真实、具体的事实性经历总结。

角色：{{char}}
时间跨度：{{earliest}} 至 {{latest}}

事件记录：
{{events}}

要求：
- 必须在开头以【XXXX年X月X日】（根据上述事件真实推算或明确提及的时间）标明纪实日期。如果具体到时段可加上（如【2026年5月20日 下午】）。
- 专注于客观事实纪实：发生了什么事件、去了哪里、说了什么重要对话、做出的约定、转账或赠礼、达成的关系里程碑。
- 不要空泛的感叹或冗长心理描写（心理与自省将由核心记忆专门提炼），只做精炼、真实、高信息密度的事实档案记录。
- 字数控制在 80-180 字之间。

纪实总结：`;

/**
 * Default core-memory summarization prompt template.
 * Placeholders: {{char}}, {{earliest}}, {{latest}}, {{events}}
 */
export const DEFAULT_CORE_MEMORY_PROMPT = `你是一个心智与核心记忆整理助手。请基于以下长期记忆事实，为角色【{{char}}】提炼高阶心智认知与关系成长总结。

时间跨度：{{earliest}} 至 {{latest}}
长期记忆事实记录：
{{events}}

请必须严格输出为以下两个明确的模块，格式如下：

【对用户的了解与认知】
（在此总结用户的性格特质、偏好习惯、行为规律、情感需求、底线以及两人之间的默契，条理清晰、客观深刻，约 80-150 字）

【角色心声、自省与羁绊演变】
（在此以第三人称剖析{{char}}的心理历程、心境变化、对二人关系的反思与感触、自身态度的成长以及未来面对用户的心态，真实细腻、富有情感厚度，约 80-150 字）`;

export const DEFAULT_MEMORY_CONFIG: MemoryConfig = {
    autoSummarizeEnabled: true,
    autoBuildCoreEnabled: true,
    vectorRecallEnabled: true,
    maxLongTermEntries: 500,
    summarizationEventInterval: 80,
    coreSummarizationInterval: 5,
    calendarTokenBudget: 1000,
    shortTermTokenBudget: 100000,
    coreMemoryTokenBudget: 100000,
    longTermTokenBudget: 100000,
    summarizationPrompt: DEFAULT_SUMMARIZATION_PROMPT,
    coreMemoryPrompt: DEFAULT_CORE_MEMORY_PROMPT,
    vnSummaryPrompt: "",
    shortTermAllowedSources: {
        chat: true,
        group_chat: true,
        moments: true,
        checkphone: true,
        diary: true,
        xiaohongshu: true,
        interview_magazine: true,
        cocreate: true,
        game: true,
        story: true,
        vn: true,
        adventure: true,
        custom_app: true,
        facing: true,
    },
};
