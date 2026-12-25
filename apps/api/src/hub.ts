import type { Server } from "node:http";
import type { Logger } from "pino";
import { WebSocket, WebSocketServer } from "ws";
import { db } from "@kb/database";
import { setTimeout as sleep } from "node:timers/promises";

export type Limits = {
  WS_CLIENTS: number;
  WS_BUFFER_BYTES: number;
  WS_HEARTBEAT_MS: number;
  WS_PAGE: number;
};
export function parseUpgrade(url: string) {
  const u = new URL(url, "http://local");
  const q = u.searchParams;
  if (
    u.pathname !== "/ws" ||
    q.get("matchId") !== "demo" ||
    q.getAll("matchId").length !== 1 ||
    q.getAll("since").length > 1 ||
    [...q.keys()].some((k) => k !== "matchId" && k !== "since")
  )
    throw Error("Invalid match");
  const raw = q.get("since") ?? "0";
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    throw Error("Invalid cursor");
  return Number(raw);
}
type Peer = {
  socket: WebSocket;
  cursor: number;
  boundary: number;
  busy: boolean;
  alive: boolean;
};
export function overLimit(bytes: number, frame: string, limit: number) {
  return bytes + Buffer.byteLength(frame) > limit;
}
async function page(after: number, to: number) {
  const keys = [];
  for (let s = after + 1; s <= to; s++)
    for (const t of ["match_start", "ball", "innings_end", "match_end"])
      keys.push(s + ":" + t);
  return db.outboxEvent.findMany({
    where: { matchId: "demo", eventKey: { in: keys } },
    select: { eventKey: true, payload: true, createdAt: true },
    orderBy: { id: "asc" },
  });
}
export function attachHub(server: Server, limits: Limits, log: Logger) {
  const hub = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  const peers = new Set<Peer>();
  let high = 0,
    closing = false,
    pending = 0;
  const pages = new Map<string, ReturnType<typeof page>>();
  function read(after: number, to: number) {
    const key = after + "-" + to;
    const shared = pages.get(key);
    if (shared) return shared;
    const job = page(after, to).finally(() => pages.delete(key));
    pages.set(key, job);
    return job;
  }
  async function drain(peer: Peer) {
    const ws = peer.socket;
    if (peer.busy || peer.cursor >= high) return;
    peer.busy = true;
    try {
      while (
        !closing &&
        ws.readyState === WebSocket.OPEN &&
        peer.cursor < high
      ) {
        const to = Math.min(peer.cursor + limits.WS_PAGE, high);
        const rows = await read(peer.cursor, to);
        const start = peer.cursor;
        for (const row of rows) {
          if (closing || ws.readyState !== WebSocket.OPEN) return;
          const seq = Number(row.eventKey.split(":")[0]);
          const ball = row.eventKey.endsWith(":ball");
          if (ball && seq !== peer.cursor + 1)
            throw Error("Discontinuous replay");
          const replay =
            seq <= peer.boundary ||
            seq < high ||
            Date.now() - row.createdAt.getTime() > 1500;
          const data = JSON.stringify({ ...(row.payload as object), replay });
          if (overLimit(ws.bufferedAmount, data, limits.WS_BUFFER_BYTES)) {
            log.warn({ cursor: peer.cursor }, "Slow consumer");
            ws.close(1013, "Resume from last applied cursor");
            return;
          }
          ws.send(data);
          if (ball) peer.cursor = seq;
        }
        if (peer.cursor === start || peer.cursor !== to)
          throw Error("Missing history");
        if (peer.cursor < high) await sleep(5);
      }
    } catch {
      log.warn({ cursor: peer.cursor }, "Replay interrupted");
      ws.close(1011, "Refresh snapshot");
    } finally {
      peer.busy = false;
    }
  }
  // A moving integer watermark represents all buffered work, including during replay.
  function notify(seq: number) {
    high = Math.max(seq, high);
    for (const peer of peers) void drain(peer);
  }
  const watermark = async () =>
    (
      await db.match.findUniqueOrThrow({
        where: { id: "demo" },
        select: { lastSeq: true },
      })
    ).lastSeq;
  let checking = false;
  let recheck = false;
  async function reconcile() {
    if (!peers.size || closing) return;
    if (checking) {
      recheck = true;
      return;
    }
    checking = true;
    try {
      do {
        recheck = false;
        notify(await watermark());
      } while (recheck && peers.size && !closing);
    } catch {
      log.warn("Cursor reconciliation failed");
    } finally {
      checking = false;
    }
  }
  const recovery = setInterval(reconcile, 400);
  const heartbeat = setInterval(() => {
    for (const p of peers) {
      if (!p.alive || p.socket.readyState !== WebSocket.OPEN)
        p.socket.terminate();
      else {
        p.alive = false;
        p.socket.ping();
      }
    }
  }, limits.WS_HEARTBEAT_MS);
  server.on("upgrade", async (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    const reject = (code: number) =>
      socket.end("HTTP/1.1 " + code + " Rejected\r\nConnection: close\r\n\r\n");
    if (closing || peers.size + pending >= limits.WS_CLIENTS)
      return reject(503);
    let cursor: number;
    try {
      cursor = parseUpgrade(req.url ?? "");
    } catch {
      return reject(400);
    }
    pending++;
    try {
      const boundary = await watermark();
      if (cursor > boundary) return reject(400);
      if (closing || socket.destroyed) return socket.destroy();
      hub.handleUpgrade(req, socket, head, (ws) => {
        const peer = { socket: ws, cursor, boundary, busy: false, alive: true };
        peers.add(peer);
        log.info({ cursor, boundary, connections: peers.size }, "WS joined");
        ws.on("pong", () => {
          peer.alive = true;
        });
        ws.on("message", () => ws.close(1008, "Read only"));
        ws.on("error", () => ws.terminate());
        ws.on("close", (code) => {
          peers.delete(peer);
          log.info(
            { code, cursor: peer.cursor, connections: peers.size },
            "WS left",
          );
        });
        notify(boundary);
      });
    } catch {
      reject(503);
    } finally {
      pending--;
    }
  });
  return {
    notify(seq: number) {
      if (seq > high) void reconcile();
    },
    reconcile() {
      void reconcile();
    },
    close() {
      closing = true;
      clearInterval(heartbeat);
      clearInterval(recovery);
      for (const p of peers) p.socket.close(1001, "Restart");
      setTimeout(() => {
        for (const p of peers) p.socket.terminate();
      }, 750).unref();
      hub.close();
    },
  };
}
