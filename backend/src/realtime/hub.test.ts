import { once } from "node:events";
import { createServer } from "node:http";
import { test, expect, vi } from "vitest";
import { WebSocket } from "ws";
import { pino } from "pino";
import { db } from "@kb/database";
import { parseUpgrade, overLimit, attachHub } from "./hub";
test("strict native upgrade cursors and room", () => {
  expect(parseUpgrade("/ws?matchId=demo&since=012")).toBe(12);
  expect(parseUpgrade("/ws?matchId=demo")).toBe(0);
  for (const raw of ["-1", "1.2", "abc", "", "3&since=1", "99999999999999999"])
    expect(() => parseUpgrade("/ws?matchId=demo&since=" + raw)).toThrow();
  for (const url of [
    "/ws?matchId=other",
    "/ws?matchId=demo&matchId=demo",
    "/ws?matchId=demo&extra=1",
    "/socket?matchId=demo",
  ])
    expect(() => parseUpgrade(url)).toThrow();
});
test("slow consumer budget counts encoded bytes", () => {
  expect(overLimit(511, "é", 512)).toBe(true);
  expect(overLimit(510, "é", 512)).toBe(false);
});

test("a saturated write queue closes with 1013 before sending any replay", async () => {
  const server = createServer();
  const hub = attachHub(
    server,
    { WS_CLIENTS: 2, WS_PAGE: 8, WS_BUFFER_BYTES: 512, WS_HEARTBEAT_MS: 5000 },
    pino({ enabled: false }),
  );
  try {
    vi.spyOn(db.match, "findUniqueOrThrow").mockResolvedValue({
      lastSeq: 500000,
    } as Awaited<ReturnType<typeof db.match.findUniqueOrThrow>>);
    const read = vi.spyOn(db.outboxEvent, "findMany").mockResolvedValue([
      {
        eventKey: "1:ball",
        payload: { type: "ball", seq: 1 },
        createdAt: new Date(),
      },
    ] as unknown as Awaited<ReturnType<typeof db.outboxEvent.findMany>>);
    vi.spyOn(WebSocket.prototype, "bufferedAmount", "get").mockReturnValue(511);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No socket");
    const ws = new WebSocket(
      "ws://127.0.0.1:" + addr.port + "/ws?matchId=demo&since=0",
    );
    let n = 0;
    ws.on("message", () => n++);
    const [code] = await once(ws, "close");
    expect(code).toBe(1013);
    expect(n).toBe(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][0]?.where?.eventKey).toEqual({
      in: Array.from({ length: 8 }, (_, i) =>
        ["match_start", "ball", "innings_end", "match_end"].map(
          (k) => i + 1 + ":" + k,
        ),
      ).flat(),
    });
  } finally {
    hub.close();
    server.close();
    vi.restoreAllMocks();
  }
});

test("reconcile coalesces a wakeup arriving during an in-flight watermark read", async () => {
  const server = createServer();
  const hub = attachHub(
    server,
    { WS_CLIENTS: 2, WS_PAGE: 8, WS_BUFFER_BYTES: 4096, WS_HEARTBEAT_MS: 5000 },
    pino({ enabled: false }),
  );
  try {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(db.match, "findUniqueOrThrow").mockImplementation((async () => {
      calls++;
      if (calls === 2) await gate;
      return { lastSeq: calls >= 3 ? 1 : 0 };
    }) as unknown as typeof db.match.findUniqueOrThrow);
    vi.spyOn(db.outboxEvent, "findMany").mockResolvedValue([
      {
        eventKey: "1:ball",
        payload: { type: "ball", seq: 1 },
        createdAt: new Date(),
      },
    ] as unknown as Awaited<ReturnType<typeof db.outboxEvent.findMany>>);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No socket");
    const ws = new WebSocket(
      "ws://127.0.0.1:" + addr.port + "/ws?matchId=demo&since=0",
    );
    const message = once(ws, "message");
    await once(ws, "open");
    hub.reconcile();
    hub.notify(1);
    release();
    const [raw] = await message;
    expect(JSON.parse(raw.toString())).toMatchObject({
      type: "ball",
      seq: 1,
      replay: false,
    });
    expect(calls).toBe(3);
  } finally {
    hub.close();
    server.close();
    vi.restoreAllMocks();
  }
});
