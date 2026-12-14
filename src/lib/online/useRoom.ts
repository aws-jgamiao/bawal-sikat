"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameSettings } from "@/lib/game/settings";
import type { Verdict } from "@/lib/game/types";
import { call, GameError, supabase } from "./client";

export type Phase = "LOBBY" | "QUESTION" | "ANSWERING" | "REVEAL" | "REVIEW" | "SCOREBOARD" | "NEXT_ROUND" | "GAME_OVER";

export interface RoomState {
  server_now: string;
  room: {
    id: string;
    code: string;
    phase: Phase;
    phase_ends_at: string | null;
    host_player_id: string | null;
    settings: GameSettings;
    version: number;
  };
  me: { player_id: string };
  players: { id: string; nickname: string; avatar: string; connected: boolean; left: boolean; score: number; submitted: boolean }[];
  round?: {
    id: string;
    no: number;
    total: number;
    question: { id: string; prompt: string; category: string };
    answer_starts_at: string | null;
    deadline_at: string | null;
    submitted_count: number;
    eligible_count: number;
  };
  my_submission?: { text: string; locked: boolean } | null;
  results?: { player_id: string; text: string; verdict: Verdict; points: number; community_approved: boolean; answer_key: string }[];
  disputes?: {
    id: string;
    text: string;
    normalized: string;
    status: "voting" | "approved" | "rejected";
    eligible: number;
    owners: string[];
    approve: number;
    reject: number;
    my_vote: boolean | null;
  }[];
  other_answers?: string[];
  history?: { round: number; player_id: string; verdict: Verdict; points: number; answer_key: string | null }[];
}

export type Status = "loading" | "ready" | "gone" | "error";

/**
 * Keeps one room in sync:
 *  - listens for the room's version bump over Supabase Realtime and re-reads bs_state
 *  - polls every few seconds as a fallback if the socket drops
 *  - sends a heartbeat every 10 s (this is how "connected" and host handover work)
 *  - nudges bs_tick when a server deadline passes, so timers advance even if the host is gone
 */
export function useRoom(roomId: string | null) {
  const [state, setState] = useState<RoomState | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [offset, setOffset] = useState(0); // serverTime - clientTime, ms
  const [live, setLive] = useState(false);
  const inflight = useRef(false);
  const again = useRef(false);
  const lastVersion = useRef(-1);

  const refresh = useCallback(async () => {
    if (!roomId) return;
    if (inflight.current) {
      again.current = true; // coalesce bursts of realtime events into one extra read
      return;
    }
    inflight.current = true;
    do {
      again.current = false;
      try {
        const t0 = Date.now();
        const s = await call<RoomState>("bs_state", { p_room: roomId });
        const t1 = Date.now();
        setOffset(new Date(s.server_now).getTime() - (t0 + t1) / 2);
        lastVersion.current = s.room.version;
        setState(s);
        setStatus("ready");
      } catch (e) {
        if (e instanceof GameError && (e.code === "NOT_IN_ROOM" || e.code === "ROOM_NOT_FOUND")) setStatus("gone");
        else setStatus((st) => (st === "loading" ? "error" : st));
      }
    } while (again.current);
    inflight.current = false;
  }, [roomId]);

  // realtime subscription
  useEffect(() => {
    if (!roomId) return;
    const sb = supabase();
    const ch = sb
      .channel(`room:${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          setStatus("gone");
          return;
        }
        const v = (payload.new as { version?: number }).version ?? 0;
        if (v !== lastVersion.current) void refresh();
      })
      .subscribe((st) => {
        setLive(st === "SUBSCRIBED");
        if (st === "SUBSCRIBED") void refresh();
      });
    return () => {
      void sb.removeChannel(ch);
    };
  }, [roomId, refresh]);

  // heartbeat + fallback polling
  useEffect(() => {
    if (!roomId) return;
    const beat = () => call("bs_heartbeat", { p_room: roomId }).catch(() => {});
    // first read right after the first heartbeat, so I show up as connected
    void beat().then(() => refresh());
    const hb = setInterval(beat, 10_000);
    const poll = setInterval(() => void refresh(), live ? 8_000 : 2_500);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void beat();
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      clearInterval(hb);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [roomId, refresh, live]);

  // deadline nudges
  const phase = state?.room.phase;
  const endsAt = state?.room.phase_ends_at;
  useEffect(() => {
    if (!roomId || !phase || phase === "LOBBY" || phase === "GAME_OVER") return;
    const tick = () => call("bs_tick", { p_room: roomId }).catch(() => {});
    const end = endsAt ? new Date(endsAt).getTime() : null;
    const due = end === null ? null : end - (Date.now() + offset) + 250 + Math.random() * 500;
    const first = due === null ? null : setTimeout(tick, Math.max(0, due));
    // safety net: keep nudging while overdue, and in ANSWERING re-check now and
    // then because a player may have dropped out (then nobody is left to wait for)
    const every = setInterval(() => {
      const overdue = end !== null && Date.now() + offset > end + 1500;
      if (overdue || phase === "ANSWERING") void tick();
    }, 5_000);
    return () => {
      if (first) clearTimeout(first);
      clearInterval(every);
    };
  }, [roomId, phase, endsAt, offset]);

  const serverNow = useCallback(() => Date.now() + offset, [offset]);
  return { state, status, refresh, serverNow, live };
}

/** Ticks a re-render a few times per second while active. */
export function useClock(active: boolean, ms = 250) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
}
