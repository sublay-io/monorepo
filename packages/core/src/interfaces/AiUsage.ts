/** A per-user AI limit's period: a fixed UTC day or calendar month. */
export type AiUsagePeriod = "day" | "month";

/** One limit's state: tokens used this period, and the limit (`null` = no limit). */
export interface AiUsageEntry {
  /** Tokens used this period, including requests still in progress. */
  used: number;
  /** The project's limit for this kind, or `null` when there is none. */
  max: number | null;
}

/**
 * The acting user's AI usage in the current period, against the project's
 * per-user limits (`GET /ai/usage`).
 */
export interface AiUsage {
  period: AiUsagePeriod;
  /** When the current period ends and usage starts again from 0 (ISO, UTC). */
  resetsAt: string;
  /** Tokens the AI model read (Ask's prompts). */
  readTokens: AiUsageEntry;
  /** Tokens the AI model wrote (Ask's answers). */
  writtenTokens: AiUsageEntry;
  /** Tokens embedded from the user's own questions (search, Ask, directed match). */
  embeddingTokens: AiUsageEntry;
}

/**
 * Why an Ask answer stopped, from the stream's `done` event.
 * - `complete` — the answer finished on its own.
 * - `userLimit` — it reached what was left of the user's written-tokens limit.
 * - `answerCap` — it reached the project's answer cap (`maxAnswerTokens`).
 * - `modelLimit` — it reached the model's own output maximum.
 * - `contentFilter` — the model's content filter stopped it.
 */
export type AskFinishReason =
  | "complete"
  | "userLimit"
  | "answerCap"
  | "modelLimit"
  | "contentFilter";
