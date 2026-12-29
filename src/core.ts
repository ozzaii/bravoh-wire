/**
 * bravoh-wire core — a tiny factory for Zod-typed WebSocket frame protocols.
 *
 * Design (carried over from production):
 * - Discriminated union on the `type` field
 * - Loose payloads (`passthrough`) so servers can add fields without breaking
 *   older clients mid-rollout
 * - Unknown or invalid frames are logged and ignored — the parser never throws
 */

import { z } from "zod"

// ---------------------------------------------------------------------------
// Logger — swappable, no dependency on any logging library
// ---------------------------------------------------------------------------

export interface WireLogger {
  warn(event: string, detail: Record<string, unknown>): void
}

/** Drops everything. For tests or when you wire your own telemetry. */
export const silentLogger: WireLogger = { warn: () => {} }

/** Default: console.warn with a `[bravoh-wire]` prefix. */
export const consoleLogger: WireLogger = {
  warn: (event, detail) => console.warn(`[bravoh-wire] ${event}`, detail),
}

// ---------------------------------------------------------------------------
// Frame builders
// ---------------------------------------------------------------------------

const defaultData = () => z.record(z.string(), z.unknown()).optional().nullable()
type DefaultData = ReturnType<typeof defaultData>

/**
 * The production payload convention: an object schema that keeps unknown keys
 * (`passthrough`) and tolerates a missing `data` field entirely.
 *
 * Zod's default object parsing silently STRIPS unknown keys — we learned that
 * in production when new server fields vanished before reaching the UI.
 * `passthrough` is what makes rolling deploys safe.
 */
export function payload<S extends z.ZodRawShape>(shape: S) {
  return z.object(shape).passthrough().optional()
}

/**
 * Build one frame schema: `{ type: "<name>", data: <payload> }`.
 *
 * - `frame("pong")` — signal frame, data is an optional/nullable record
 * - `frame("stream_chunk", payload({ text: z.string().optional() }))` — loose payload
 * - `frame("compose_ready", z.object({...}).passthrough())` — required payload
 */
export function frame<T extends string, D extends z.ZodType>(
  type: T,
  data: D,
): z.ZodObject<{ type: z.ZodLiteral<T>; data: D }>
export function frame<T extends string>(
  type: T,
): z.ZodObject<{ type: z.ZodLiteral<T>; data: DefaultData }>
// Zod 3's inferred object type isn't a common return type for both overloads.
export function frame(type: string, data?: z.ZodType): z.ZodType {
  return z.object({ type: z.literal(type), data: data ?? defaultData() })
}

// ---------------------------------------------------------------------------
// Protocol
// ---------------------------------------------------------------------------

export type AnyFrameSchema = z.ZodObject<{ type: z.ZodLiteral<string>; data: z.ZodType }>

/** The message union a set of frame schemas parses into. */
export type InferFrame<F extends readonly AnyFrameSchema[]> = z.infer<F[number]>

export interface ProtocolOptions {
  /** Where parse warnings go. Defaults to `consoleLogger`. */
  logger?: WireLogger
}

export interface Protocol<F extends readonly AnyFrameSchema[]> {
  /** The discriminated-union schema over every frame. */
  schema: z.ZodType<InferFrame<F>>
  /** The frame schemas this protocol was built from. */
  frames: F
  /** Every registered frame type string. */
  frameTypes: readonly string[]
  /**
   * Parse a raw frame — accepts the raw `MessageEvent.data` string or an
   * already-JSON-parsed value. Returns the typed frame, or `null` for
   * unknown/invalid frames (logged, never thrown — unknown frame types are
   * expected during rollouts).
   */
  parse(raw: unknown): InferFrame<F> | null
  /** A new protocol with additional frames appended. The original is untouched. */
  extend<G extends readonly [AnyFrameSchema, ...AnyFrameSchema[]]>(
    more: G,
  ): Protocol<readonly [...F, ...G]>
}

export function createProtocol<const F extends readonly [AnyFrameSchema, ...AnyFrameSchema[]]>(
  frames: F,
  opts: ProtocolOptions = {},
): Protocol<F> {
  const logger = opts.logger ?? consoleLogger
  // The cast keeps us compatible with both zod v3 and v4 option typings;
  // runtime shape is guaranteed by AnyFrameSchema.
  const schema = z.discriminatedUnion("type", [...frames] as never) as unknown as z.ZodType<
    InferFrame<F>
  >

  const frameTypes = frames.map((f) => f.shape.type.value as string)

  return {
    schema,
    frames,
    frameTypes,
    parse(raw: unknown): InferFrame<F> | null {
      let value = raw
      if (typeof raw === "string") {
        try {
          value = JSON.parse(raw)
        } catch {
          logger.warn("invalid_json", { preview: raw.slice(0, 120) })
          return null
        }
      }
      const result = schema.safeParse(value)
      if (result.success) return result.data

      const rawType =
        value && typeof value === "object" && "type" in value
          ? String((value as { type: unknown }).type)
          : "unknown"
      logger.warn("schema_parse_warning", {
        type: rawType,
        issue: result.error.issues?.[0]?.message ?? "unknown",
      })
      return null
    },
    extend(more) {
      return createProtocol([...frames, ...more] as unknown as [AnyFrameSchema, ...AnyFrameSchema[]], opts) as never
    },
  }
}
