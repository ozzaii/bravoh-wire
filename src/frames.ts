/**
 * The core AI-chat frame set — extracted verbatim from BRAVOH's production
 * WebSocket protocol (the wire between a FastAPI agent backend and a React 19
 * streaming chat UI).
 *
 * Families:
 * - lifecycle:      connected, pong, error, message_ack, message_received, rate_limited
 * - conversation:   conversation_created, conversation_loaded, conversation_cleared, title_updated
 * - presence:       typing, thinking, message_interrupted
 * - streaming:      stream_start, stream_chunk, stream_end
 * - tools:          tool_start, tool_progress, tool_complete, tool_backgrounded,
 *                   tool_landed, tool_failed, reinvocation
 * - rich message:   agent_message
 * - async jobs:     compose_ready, compose_streaming, compose_progress,
 *                   image_ready, image_progress
 */

import { z } from "zod"
import { createProtocol, frame, payload, type InferFrame, type ProtocolOptions } from "./core"

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

/** Agent identifier — deliberately loose so backends can rename agents freely. */
export const agentType = z.string()

export const suggestion = z.object({
  label: z.string(),
  intent: z.string(),
})

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export const connected = frame(
  "connected",
  payload({
    heartbeat_ready: z.boolean().optional(),
    heartbeat_teaser: z
      .object({
        headline: z.string(),
        findings_count: z.number(),
        insight_ids: z.array(z.string()).optional(),
      })
      .optional()
      .nullable(),
  }),
)

export const pong = frame("pong")

export const errorFrame = frame(
  "error",
  payload({
    message: z.string().optional(),
  }),
)

export const messageAck = frame(
  "message_ack",
  payload({
    message_id: z.string(),
  }),
)

export const messageReceived = frame(
  "message_received",
  payload({
    id: z.string().optional(),
    role: z.string().optional(),
    content: z.string().optional(),
    timestamp: z.string().optional(),
  }),
)

export const rateLimited = frame(
  "rate_limited",
  payload({
    reason: z.string().optional(),
  }),
)

// ---------------------------------------------------------------------------
// Conversation management
// ---------------------------------------------------------------------------

export const conversationCreated = frame(
  "conversation_created",
  payload({
    conversation_id: z.string(),
  }),
)

export const conversationLoaded = frame(
  "conversation_loaded",
  payload({
    conversation_id: z.string(),
    project_id: z.string().optional().nullable(),
    project_name: z.string().optional().nullable(),
    messages: z
      .array(
        z.object({
          id: z.string(),
          role: z.enum(["user", "assistant"]),
          content: z.string(),
          timestamp: z.string(),
          agent: agentType.optional().nullable(),
          metadata: z.record(z.string(), z.unknown()).optional().nullable(),
        }),
      )
      .optional(),
  }),
)

export const conversationCleared = frame("conversation_cleared")

export const titleUpdated = frame("title_updated")

// ---------------------------------------------------------------------------
// Presence
// ---------------------------------------------------------------------------

export const typing = frame(
  "typing",
  payload({
    is_typing: z.boolean(),
  }),
)

export const thinking = frame(
  "thinking",
  payload({
    text: z.string().optional(),
  }),
)

export const messageInterrupted = frame("message_interrupted")

// ---------------------------------------------------------------------------
// Streaming
// ---------------------------------------------------------------------------

export const streamStart = frame(
  "stream_start",
  payload({
    message_id: z.string(),
    agent: agentType.optional(),
  }),
)

export const streamChunk = frame(
  "stream_chunk",
  payload({
    text: z.string().optional(),
    message_id: z.string().optional(),
  }),
)

export const streamEnd = frame("stream_end")

// ---------------------------------------------------------------------------
// Tool lifecycle — sync tools run inline; long tools background and "land"
// ---------------------------------------------------------------------------

export const toolStart = frame(
  "tool_start",
  payload({
    tool: z.string(),
    announcement: z.string().optional(),
    reasoning: z.string().optional(),
  }),
)

export const toolProgress = frame(
  "tool_progress",
  payload({
    tool: z.string().optional(),
    step: z.string().optional(),
  }),
)

export const toolComplete = frame(
  "tool_complete",
  payload({
    tool: z.string().optional(),
    summary: z.string().optional(),
    error: z.boolean().optional(),
  }),
)

export const toolBackgrounded = frame(
  "tool_backgrounded",
  payload({
    job_id: z.string().optional(),
    tool_name: z.string().optional(),
    estimated_seconds: z.number().optional(),
  }),
)

export const toolLanded = frame(
  "tool_landed",
  payload({
    job_id: z.string().optional(),
    tool_name: z.string().optional(),
    elapsed_ms: z.number().optional(),
    audio_url: z.string().optional(),
    quote_key: z.string().optional(),
    caption: z.string().optional(),
    title: z.string().optional(),
  }),
)

export const toolFailed = frame(
  "tool_failed",
  payload({
    job_id: z.string().optional(),
    tool_name: z.string().optional(),
    error: z.string().optional(),
  }),
)

/** The agent decided to run another loop after tool results came back. */
export const reinvocation = frame("reinvocation")

// ---------------------------------------------------------------------------
// The rich agent message — the full turn, delivered after streaming completes
// ---------------------------------------------------------------------------

export const agentMessage = frame(
  "agent_message",
  payload({
    conversation_id: z.string().optional(),
    message_id: z.string().optional(),
    content: z.string().optional(),
    timestamp: z.string().optional(),
    agent: agentType.optional(),
    audio_quotes: z.array(z.string()).optional().nullable(),
    resolved_quotes: z.array(z.record(z.string(), z.unknown())).optional().nullable(),
    video_quotes: z.array(z.string()).optional().nullable(),
    resolved_video_quotes: z
      .array(
        z.object({
          raw: z.string(),
          video_id: z.string(),
          start: z.number(),
          end: z.number(),
          label: z.string(),
          title: z.string(),
          mode: z.enum(["music", "video"]),
          thumbnail_url: z.string(),
        }),
      )
      .optional()
      .nullable(),
    tool_calls: z.array(z.record(z.string(), z.unknown())).optional().nullable(),
    tool_results: z.record(z.string(), z.unknown()).optional().nullable(),
    analysis_cards: z.array(z.record(z.string(), z.unknown())).optional().nullable(),
    heartbeat: z.record(z.string(), z.unknown()).optional().nullable(),
    generated_image: z
      .object({
        url: z.string(),
        prompt: z.string(),
      })
      .optional()
      .nullable(),
    suggestions: z.array(suggestion).optional().nullable(),
    trace_id: z.string().optional(),
    stream_msg_id: z.string().optional().nullable(),
    milestones: z
      .array(
        z.object({
          title: z.string(),
          week_offset: z.number(),
          description: z.string().optional(),
        }),
      )
      .optional()
      .nullable(),
    release_date: z.string().optional().nullable(),
  }),
)

// ---------------------------------------------------------------------------
// Async jobs — generation kicked off in a turn, delivered whenever it's done
// ---------------------------------------------------------------------------

export const composeReady = frame(
  "compose_ready",
  z
    .object({
      job_id: z.string(),
      task: z.string().nullish(),
      caption: z.string().nullish(),
      storage_url: z.string().nullish(),
      audio_url: z.string().nullish(),
      quote_key: z.string().nullish(),
      bpm: z.number().nullish(),
      segments: z
        .array(
          z.object({
            label: z.string(),
            start: z.number(),
            end: z.number(),
            energy: z.number().nullish(),
          }),
        )
        .nullish(),
      self_reflection: z
        .object({
          score: z.number().nullish(),
          issues: z.string().nullish(),
          passed: z.boolean().nullish(),
          failed_checks: z.array(z.string()).nullish(),
          cosine: z.number().nullish(),
          bpm: z.number().nullish(),
          rms_db: z.number().nullish(),
        })
        .nullish(),
      status: z.string().nullish(),
      identity_seeded: z.boolean().nullish(),
      seeded_bpm: z.number().nullish(),
      seeded_key: z.string().nullish(),
      seeded_genre: z.string().nullish(),
    })
    .passthrough(),
)

export const composeStreaming = frame(
  "compose_streaming",
  z.object({
    job_id: z.string(),
    stream_url: z.string(),
    caption: z.string().optional(),
    task: z.string().optional(),
    provider: z.string().optional(),
  }),
)

export const composeProgress = frame(
  "compose_progress",
  z.object({
    job_id: z.string(),
    status: z.string(),
    progress: z.number().optional(),
    caption: z.string().optional(),
    task: z.string().optional(),
  }),
)

export const imageReady = frame(
  "image_ready",
  z.object({
    job_id: z.string(),
    prompt: z.string().optional(),
    style: z.string().optional(),
    public_url: z.string().optional(),
    url: z.string().optional(),
  }),
)

export const imageProgress = frame(
  "image_progress",
  z.object({
    job_id: z.string(),
    status: z.string(),
    progress: z.number().optional(),
    prompt: z.string().optional(),
    error: z.string().optional(),
  }),
)

// ---------------------------------------------------------------------------
// The assembled core protocol
// ---------------------------------------------------------------------------

export const coreFrames = [
  connected,
  conversationCreated,
  conversationLoaded,
  conversationCleared,
  titleUpdated,
  typing,
  messageInterrupted,
  thinking,
  streamStart,
  streamChunk,
  streamEnd,
  toolStart,
  toolComplete,
  toolProgress,
  toolBackgrounded,
  toolLanded,
  toolFailed,
  reinvocation,
  agentMessage,
  pong,
  errorFrame,
  messageAck,
  messageReceived,
  rateLimited,
  composeReady,
  composeStreaming,
  composeProgress,
  imageReady,
  imageProgress,
] as const

/** Build the production AI-chat protocol, optionally with your own logger. */
export function aiChatProtocol(opts?: ProtocolOptions) {
  return createProtocol(coreFrames, opts)
}

/** Union of every core frame. */
export type AiChatFrame = InferFrame<typeof coreFrames>

// Per-frame inferred types, for switch-case narrowing at call sites.
export type ConnectedFrame = z.infer<typeof connected>
export type PongFrame = z.infer<typeof pong>
export type ErrorFrame = z.infer<typeof errorFrame>
export type MessageAckFrame = z.infer<typeof messageAck>
export type MessageReceivedFrame = z.infer<typeof messageReceived>
export type RateLimitedFrame = z.infer<typeof rateLimited>
export type ConversationCreatedFrame = z.infer<typeof conversationCreated>
export type ConversationLoadedFrame = z.infer<typeof conversationLoaded>
export type ConversationClearedFrame = z.infer<typeof conversationCleared>
export type TitleUpdatedFrame = z.infer<typeof titleUpdated>
export type TypingFrame = z.infer<typeof typing>
export type ThinkingFrame = z.infer<typeof thinking>
export type MessageInterruptedFrame = z.infer<typeof messageInterrupted>
export type StreamStartFrame = z.infer<typeof streamStart>
export type StreamChunkFrame = z.infer<typeof streamChunk>
export type StreamEndFrame = z.infer<typeof streamEnd>
export type ToolStartFrame = z.infer<typeof toolStart>
export type ToolProgressFrame = z.infer<typeof toolProgress>
export type ToolCompleteFrame = z.infer<typeof toolComplete>
export type ToolBackgroundedFrame = z.infer<typeof toolBackgrounded>
export type ToolLandedFrame = z.infer<typeof toolLanded>
export type ToolFailedFrame = z.infer<typeof toolFailed>
export type ReinvocationFrame = z.infer<typeof reinvocation>
export type AgentMessageFrame = z.infer<typeof agentMessage>
export type ComposeReadyFrame = z.infer<typeof composeReady>
export type ComposeStreamingFrame = z.infer<typeof composeStreaming>
export type ComposeProgressFrame = z.infer<typeof composeProgress>
export type ImageReadyFrame = z.infer<typeof imageReady>
export type ImageProgressFrame = z.infer<typeof imageProgress>
