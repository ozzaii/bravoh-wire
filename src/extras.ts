/**
 * BRAVOH's product-specific frames — kept out of the core set on purpose.
 *
 * These are the frames our own app appends via `protocol.extend(...)`: they
 * exist here both because we use them and as a worked example of extending
 * the core protocol with your product's domain frames.
 */

import { z } from "zod"
import { frame, payload, type InferFrame } from "./core"
import { agentType } from "./frames"

/** Guided onboarding-tour messages with clickable actions. */
export const tourMessage = frame(
  "tour_message",
  payload({
    content: z.string().optional(),
    agent: agentType.optional(),
    step: z.string().optional(),
    actions: z
      .array(
        z.object({
          label: z.string(),
          action: z.string(),
        }),
      )
      .optional()
      .nullable(),
  }),
)

/** A trimmed audio region rendered back into chat as base64. */
export const trimAudioResult = frame(
  "trim_audio_result",
  payload({
    stem_type: z.string().optional(),
    start_sec: z.number().optional(),
    end_sec: z.number().optional(),
    audio_base64: z.string().optional(),
  }),
)

/** Files produced by a desktop-studio session, ready for pickup. */
export const studioOutputReady = frame(
  "studio_output_ready",
  payload({
    tool: z.string().optional(),
    files: z
      .array(
        z.object({
          url: z.string(),
          subfolder: z.string(),
          filename: z.string(),
          studio_output_id: z.string().optional(),
        }),
      )
      .optional(),
  }),
)

/** The desktop watcher spotted a new project file. */
export const studioFileDetected = frame(
  "studio_file_detected",
  payload({
    filename: z.string().optional(),
    parsed: z
      .object({
        version: z.number().optional(),
        keywords: z.array(z.string()).optional(),
      })
      .optional()
      .nullable(),
  }),
)

/** Gamification: a collectible card was earned mid-conversation. */
export const cardReveal = frame(
  "card_reveal",
  payload({
    card: z.object({
      id: z.string(),
      title: z.string(),
      rarity: z.enum(["common", "uncommon", "rare", "epic", "legendary"]),
      image_url: z.string().nullable(),
      trigger_event: z.string().nullable(),
      earned_at: z.string(),
    }),
  }),
)

/** A journey/challenge step was completed. */
export const journeyChallengeComplete = frame(
  "journey_challenge_complete",
  payload({
    slug: z.string().optional(),
    session_number: z.number().optional(),
  }),
)

export const bravohExtras = [
  tourMessage,
  trimAudioResult,
  studioOutputReady,
  studioFileDetected,
  cardReveal,
  journeyChallengeComplete,
] as const

export type BravohExtraFrame = InferFrame<typeof bravohExtras>

export type TourMessageFrame = z.infer<typeof tourMessage>
export type TrimAudioResultFrame = z.infer<typeof trimAudioResult>
export type StudioOutputReadyFrame = z.infer<typeof studioOutputReady>
export type StudioFileDetectedFrame = z.infer<typeof studioFileDetected>
export type CardRevealFrame = z.infer<typeof cardReveal>
export type JourneyChallengeCompleteFrame = z.infer<typeof journeyChallengeComplete>
