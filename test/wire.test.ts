import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import {
  aiChatProtocol,
  bravohExtras,
  coreFrames,
  createProtocol,
  frame,
  payload,
  silentLogger,
  type AiChatFrame,
} from "../src/index"

const proto = aiChatProtocol({ logger: silentLogger })

describe("parse", () => {
  it("parses a raw MessageEvent string into a typed frame", () => {
    const msg = proto.parse(
      JSON.stringify({ type: "stream_chunk", data: { text: "hel", message_id: "m1" } }),
    )
    expect(msg).not.toBeNull()
    if (msg?.type === "stream_chunk") {
      expect(msg.data?.text).toBe("hel")
    } else {
      throw new Error("expected stream_chunk")
    }
  })

  it("parses already-JSON-parsed values too", () => {
    const msg = proto.parse({ type: "typing", data: { is_typing: true } })
    expect(msg?.type).toBe("typing")
  })

  it("returns null and logs on unknown frame types — never throws", () => {
    const warn = vi.fn()
    const p = aiChatProtocol({ logger: { warn } })
    const msg = p.parse({ type: "totally_new_server_frame", data: {} })
    expect(msg).toBeNull()
    expect(warn).toHaveBeenCalledWith("schema_parse_warning", {
      type: "totally_new_server_frame",
      issue: expect.any(String),
    })
  })

  it("returns null and logs on invalid JSON strings", () => {
    const warn = vi.fn()
    const p = aiChatProtocol({ logger: { warn } })
    expect(p.parse("{not json")).toBeNull()
    expect(warn).toHaveBeenCalledWith("invalid_json", { preview: "{not json" })
  })

  it("returns null on frames with a valid type but invalid payload", () => {
    // compose_streaming requires job_id + stream_url
    expect(proto.parse({ type: "compose_streaming", data: { job_id: "j1" } })).toBeNull()
  })

  it("parses signal frames with no data at all", () => {
    expect(proto.parse({ type: "pong" })?.type).toBe("pong")
    expect(proto.parse({ type: "stream_end", data: null })?.type).toBe("stream_end")
  })
})

describe("rollout safety (passthrough)", () => {
  it("keeps unknown payload fields instead of stripping them", () => {
    // The production lesson: default zod objects silently STRIP unknown keys.
    // Fields a newer server sends must survive parsing on older clients.
    const msg = proto.parse({
      type: "compose_ready",
      data: { job_id: "j1", brand_new_field: "survives" },
    })
    expect(msg?.type).toBe("compose_ready")
    expect((msg?.data as Record<string, unknown>).brand_new_field).toBe("survives")
  })

  it("keeps unknown fields on optional-payload frames too", () => {
    const msg = proto.parse({
      type: "tool_complete",
      data: { tool: "search", added_later: 42 },
    })
    expect((msg?.data as Record<string, unknown>).added_later).toBe(42)
  })
})

describe("extend", () => {
  const orderShipped = frame(
    "order_shipped",
    payload({ order_id: z.string(), eta: z.string().optional() }),
  )

  it("accepts custom frames after extending", () => {
    const extended = proto.extend([orderShipped])
    const msg = extended.parse({ type: "order_shipped", data: { order_id: "o1" } })
    expect(msg?.type).toBe("order_shipped")
  })

  it("leaves the base protocol untouched", () => {
    proto.extend([orderShipped])
    expect(proto.parse({ type: "order_shipped", data: { order_id: "o1" } })).toBeNull()
  })

  it("ships BRAVOH's own product frames as a working extend example", () => {
    const extended = aiChatProtocol({ logger: silentLogger }).extend(bravohExtras)
    const msg = extended.parse({
      type: "card_reveal",
      data: {
        card: {
          id: "c1",
          title: "First Upload",
          rarity: "rare",
          image_url: null,
          trigger_event: null,
          earned_at: "2026-01-01T00:00:00Z",
        },
      },
    })
    expect(msg?.type).toBe("card_reveal")
    expect(extended.frameTypes).toHaveLength(coreFrames.length + bravohExtras.length)
  })
})

describe("protocol surface", () => {
  it("registers all 29 core frame types", () => {
    expect(proto.frameTypes).toHaveLength(29)
    expect(new Set(proto.frameTypes).size).toBe(29)
    expect(proto.frameTypes).toContain("stream_chunk")
    expect(proto.frameTypes).toContain("rate_limited")
  })

  it("narrows on the type discriminant", () => {
    const msg = proto.parse({ type: "message_ack", data: { message_id: "m9" } }) as AiChatFrame
    switch (msg.type) {
      case "message_ack":
        expect(msg.data?.message_id).toBe("m9")
        break
      default:
        throw new Error("expected message_ack")
    }
  })

  it("builds standalone protocols from scratch", () => {
    const p = createProtocol([frame("ping"), frame("pong")] as const, { logger: silentLogger })
    expect(p.parse({ type: "ping" })?.type).toBe("ping")
    expect(p.frameTypes).toEqual(["ping", "pong"])
  })
})
