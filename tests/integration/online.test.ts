import { describe, expect, it } from "vitest";
import { normalizeAnswer } from "@/lib/game/normalize";
import { enabled, guest, lit, rpc, rpcError, sql, type Guest } from "./helpers";

type State = {
  room: { id: string; code: string; phase: string; host_player_id: string; version: number };
  me: { player_id: string };
  players: { id: string; nickname: string; score: number; submitted: boolean; connected: boolean }[];
  round?: { id: string; no: number; total: number; question: { id: string }; submitted_count: number };
  my_submission?: { text: string } | null;
  results?: { player_id: string; text: string; verdict: string; points: number; community_approved: boolean }[];
  disputes?: { id: string; status: string; owners: string[] }[];
  other_answers?: string[];
};

const state = (g: Guest, room: string) => rpc<State>(g, "bs_state", { p_room: room });

/** Valid answer names for the current question (test-only lookup as db owner). */
function validNames(questionId: string, n: number): string[] {
  return sql(
    `select a.name from question_answers qa join answers a on a.id = qa.answer_id
     where qa.question_id = ${lit(questionId)} order by a.id limit ${n}`,
  ).split("\n");
}

async function setupRoom(n: number, settings: Record<string, unknown> = {}) {
  const players: Guest[] = [];
  for (let i = 0; i < n; i++) players.push(await guest());
  const created = await rpc<{ room_id: string; code: string }>(players[0], "bs_create_room", {
    p_nickname: "Host",
    p_avatar: "kalabaw",
    p_settings: { rounds: 3, answerSeconds: 30, ...settings },
  });
  for (let i = 1; i < n; i++) {
    await rpc(players[i], "bs_join_room", { p_code: created.code, p_nickname: `P${i}`, p_avatar: "pusa" });
  }
  return { players, room: created.room_id, code: created.code };
}

async function toAnswering(host: Guest, room: string) {
  await rpc(host, "bs_advance", { p_room: room });
  const s = await state(host, room);
  expect(s.room.phase).toBe("ANSWERING");
  return s;
}

describe.skipIf(!enabled)("online multiplayer (real Supabase)", () => {
  it("creates a 6-digit room, joins by code, blocks duplicate nicknames", async () => {
    const { players, room, code } = await setupRoom(2);
    expect(code).toMatch(/^\d{6}$/);
    const s = await state(players[1], room);
    expect(s.players.map((p) => p.nickname)).toEqual(["Host", "P1"]);
    const third = await guest();
    expect(await rpcError(third, "bs_join_room", { p_code: code, p_nickname: "host", p_avatar: "aso" })).toContain(
      "NICKNAME_TAKEN",
    );
    expect(await rpcError(third, "bs_join_room", { p_code: "000000x", p_nickname: "Z", p_avatar: "aso" })).toContain(
      "ROOM_NOT_FOUND",
    );
  });

  it("hides answers until reveal, scores unique/duplicate/invalid on the server", async () => {
    const { players, room } = await setupRoom(4);
    const [host, a, b, c] = players;
    await rpc(host, "bs_start_game", { p_room: room });
    let s = await state(a, room);
    expect(s.room.phase).toBe("QUESTION");
    // non-host cannot advance
    expect(await rpcError(a, "bs_advance", { p_room: room })).toContain("HOST_ONLY");
    // cannot answer before the answering phase
    expect(await rpcError(a, "bs_submit_answer", { p_room: room, p_text: "x" })).toContain("NOT_ANSWERING");
    s = await toAnswering(host, room);
    const [v1, v2] = validNames(s.round!.question.id, 2);

    await rpc(host, "bs_submit_answer", { p_room: room, p_text: v1 });
    await rpc(a, "bs_submit_answer", { p_room: room, p_text: v1.toUpperCase() });
    expect(await rpcError(a, "bs_submit_answer", { p_room: room, p_text: v2 })).toContain("ALREADY_LOCKED");

    // others see counts and who locked in, never the text
    const peek = await state(b, room);
    expect(peek.round!.submitted_count).toBe(2);
    expect(peek.results).toBeUndefined();
    expect(JSON.stringify(peek)).not.toContain(v1);
    // and cannot read the answer tables directly
    const direct = await b.client.from("answers").select("*").limit(1);
    expect(direct.data ?? []).toHaveLength(0);
    const subs = await b.client.from("submissions").select("*");
    expect(subs.data ?? []).toHaveLength(0);

    await rpc(b, "bs_submit_answer", { p_room: room, p_text: v2 });
    await rpc(c, "bs_submit_answer", { p_room: room, p_text: "zzqx not a real answer" });

    s = await state(c, room);
    expect(s.room.phase).toBe("REVEAL"); // everyone answered -> instant reveal
    const byPlayer = Object.fromEntries(s.results!.map((r) => [r.player_id, r]));
    const ids = s.players.map((p) => p.id);
    expect(byPlayer[ids[0]].verdict).toBe("duplicate");
    expect(byPlayer[ids[1]].verdict).toBe("duplicate");
    expect(byPlayer[ids[2]]).toMatchObject({ verdict: "unique", points: 100 });
    expect(byPlayer[ids[3]]).toMatchObject({ verdict: "unverified", points: 0 });
    expect(s.other_answers!.length).toBeLessThanOrEqual(6);

    // REVEAL -> REVIEW (there is an unverified answer) -> SCOREBOARD
    await rpc(host, "bs_advance", { p_room: room });
    expect((await state(host, room)).room.phase).toBe("REVIEW");
    await rpc(host, "bs_advance", { p_room: room });
    s = await state(host, room);
    expect(s.room.phase).toBe("SCOREBOARD");
    expect(s.results!.find((r) => r.player_id === ids[3])!.verdict).toBe("invalid");
    expect(s.players.find((p) => p.id === ids[2])!.score).toBe(100);
  });

  it("community vote: owner cannot vote, strict majority approves, identical answers become duplicates", async () => {
    const { players, room } = await setupRoom(5);
    const [host, a, b, c, d] = players;
    await rpc(host, "bs_start_game", { p_room: room });
    await toAnswering(host, room);
    const weird = "Totally Made Up Thing";
    await rpc(a, "bs_submit_answer", { p_room: room, p_text: weird });
    await rpc(b, "bs_submit_answer", { p_room: room, p_text: "totally made-up thing" });
    await rpc(c, "bs_submit_answer", { p_room: room, p_text: "qqqq another fake" });
    await rpc(d, "bs_submit_answer", { p_room: room, p_text: "" });
    await rpc(host, "bs_submit_answer", { p_room: room, p_text: "" });
    await rpc(host, "bs_advance", { p_room: room });
    expect((await state(host, room)).room.phase).toBe("REVIEW");

    // challenge only by an owner of an unverified answer
    expect(await rpcError(host, "bs_challenge", { p_room: room })).toContain("NOTHING_TO_CHALLENGE");
    const dispute = await rpc<string>(a, "bs_challenge", { p_room: room });
    // the other owner of the same text is not allowed to vote either
    expect(await rpcError(a, "bs_vote", { p_room: room, p_dispute: dispute, p_approve: true })).toContain("CANNOT_VOTE_OWN");
    expect(await rpcError(b, "bs_vote", { p_room: room, p_dispute: dispute, p_approve: true })).toContain("CANNOT_VOTE_OWN");
    // eligible = host, c, d = 3 -> needs 2 approvals
    expect(await rpc(host, "bs_vote", { p_room: room, p_dispute: dispute, p_approve: true })).toBe("voting");
    expect(await rpc(c, "bs_vote", { p_room: room, p_dispute: dispute, p_approve: true })).toBe("approved");

    const s = await state(d, room);
    const owners = s.results!.filter((r) => normalizeAnswer(r.text) === normalizeAnswer(weird));
    expect(owners).toHaveLength(2);
    for (const r of owners) expect(r).toMatchObject({ verdict: "duplicate", community_approved: true, points: 0 });
    // kept for admin review, not added to the verified list
    expect(sql(`select status from answer_disputes where id = ${lit(dispute)}`)).toBe("approved");
    expect(sql(`select count(*) from answer_aliases where alias_key = 'totallymadeupthing'`)).toBe("0");
  });

  it("ties are rejected", async () => {
    const { players, room } = await setupRoom(3);
    const [host, a, b] = players;
    await rpc(host, "bs_start_game", { p_room: room });
    await toAnswering(host, room);
    await rpc(a, "bs_submit_answer", { p_room: room, p_text: "fake answer zz" });
    await rpc(b, "bs_submit_answer", { p_room: room, p_text: "" });
    await rpc(host, "bs_submit_answer", { p_room: room, p_text: "" });
    await rpc(host, "bs_advance", { p_room: room });
    const dispute = await rpc<string>(a, "bs_challenge", { p_room: room });
    expect(await rpc(host, "bs_vote", { p_room: room, p_dispute: dispute, p_approve: true })).toBe("voting");
    expect(await rpc(b, "bs_vote", { p_room: room, p_dispute: dispute, p_approve: false })).toBe("rejected");
  });

  it("rejects outsiders and late joiners, keeps rooms isolated", async () => {
    const one = await setupRoom(2);
    const two = await setupRoom(2);
    const outsider = await guest();
    expect(await rpcError(outsider, "bs_state", { p_room: one.room })).toContain("NOT_IN_ROOM");
    expect(await rpcError(two.players[0], "bs_start_game", { p_room: one.room })).toContain("NOT_IN_ROOM");
    const rooms = await two.players[0].client.from("rooms").select("id");
    expect(rooms.data!.map((r) => r.id)).toEqual([two.room]);
    await rpc(one.players[0], "bs_start_game", { p_room: one.room });
    expect(
      await rpcError(outsider, "bs_join_room", { p_code: one.code, p_nickname: "Late", p_avatar: "aso" }),
    ).toContain("GAME_IN_PROGRESS");
    // signed-out (anon key only) clients cannot call anything
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_KEY!, {
      auth: { persistSession: false },
    });
    const res = await anon.rpc("bs_create_room", { p_nickname: "x", p_avatar: "aso", p_settings: {} });
    expect(res.error).not.toBeNull();
  });

  it("kick in lobby blocks rejoin; refresh rejoin keeps answers and score", async () => {
    const { players, room, code } = await setupRoom(3);
    const [host, a, b] = players;
    const s0 = await state(host, room);
    await rpc(host, "bs_kick", { p_room: room, p_player: s0.players[2].id });
    expect(await rpcError(b, "bs_join_room", { p_code: code, p_nickname: "P2", p_avatar: "aso" })).toContain("KICKED");
    expect(await rpcError(a, "bs_kick", { p_room: room, p_player: s0.players[0].id })).toContain("HOST_ONLY");

    await rpc(host, "bs_start_game", { p_room: room });
    const s = await toAnswering(host, room);
    const [v] = validNames(s.round!.question.id, 1);
    await rpc(a, "bs_submit_answer", { p_room: room, p_text: v });
    // "refresh": same anonymous user joins again mid-game
    const again = await rpc<{ rejoined: boolean }>(a, "bs_join_room", { p_code: code, p_nickname: "ignored", p_avatar: "x" });
    expect(again.rejoined).toBe(true);
    const mine = await state(a, room);
    expect(mine.my_submission?.text).toBe(v);
  });

  it("times out the answering phase on the server clock and auto-advances", async () => {
    const { players, room } = await setupRoom(2);
    const [host, a] = players;
    await rpc(host, "bs_start_game", { p_room: room });
    await toAnswering(host, room);
    await rpc(a, "bs_submit_answer", { p_room: room, p_text: "something" });
    await rpc(a, "bs_tick", { p_room: room });
    expect((await state(a, room)).room.phase).toBe("ANSWERING");
    sql(`update rounds set deadline_at = now() - interval '5 seconds' where room_id = ${lit(room)}`);
    expect(await rpcError(host, "bs_submit_answer", { p_room: room, p_text: "late" })).toContain("TOO_LATE");
    await rpc(a, "bs_tick", { p_room: room });
    const s = await state(a, room);
    expect(s.room.phase).toBe("REVEAL");
    expect(s.results!.find((r) => r.player_id === s.players[0].id)!.verdict).toBe("blank");
  });

  it("migrates host when the host disconnects", async () => {
    const { players, room } = await setupRoom(3);
    const [, a] = players;
    sql(`update players set last_seen_at = now() - interval '2 minutes' where room_id = ${lit(room)} and nickname = 'Host'`);
    await rpc(a, "bs_heartbeat", { p_room: room });
    const s = await state(a, room);
    expect(s.room.host_player_id).toBe(s.players.find((p) => p.nickname === "P1")!.id);
    // the new host can start
    await rpc(a, "bs_start_game", { p_room: room });
  });

  it("plays a full game to GAME_OVER and rematches with the same players and new questions", async () => {
    const { players, room } = await setupRoom(2, { rounds: 3 });
    const [host, a] = players;
    await rpc(host, "bs_start_game", { p_room: room });
    const firstQs: string[] = [];
    for (let r = 1; r <= 3; r++) {
      const s = await toAnswering(host, room);
      firstQs.push(s.round!.question.id);
      const [v1, v2] = validNames(s.round!.question.id, 2);
      await rpc(host, "bs_submit_answer", { p_room: room, p_text: v1 });
      await rpc(a, "bs_submit_answer", { p_room: room, p_text: v2 });
      await rpc(host, "bs_advance", { p_room: room }); // REVEAL -> SCOREBOARD
      expect((await state(host, room)).room.phase).toBe("SCOREBOARD");
      await rpc(host, "bs_advance", { p_room: room }); // next round or game over
    }
    let s = await state(a, room);
    expect(s.room.phase).toBe("GAME_OVER");
    expect(s.players.map((p) => p.score)).toEqual([300, 300]);
    expect(await rpcError(a, "bs_rematch", { p_room: room, p_start_now: true })).toContain("HOST_ONLY");
    await rpc(host, "bs_rematch", { p_room: room, p_start_now: true });
    s = await state(a, room);
    expect(s.room.phase).toBe("QUESTION");
    expect(s.players.map((p) => p.score)).toEqual([0, 0]);
    expect(firstQs).not.toContain(s.round!.question.id);
  });

  it("handles simultaneous submissions without losing any", async () => {
    const { players, room } = await setupRoom(8);
    await rpc(players[0], "bs_start_game", { p_room: room });
    const s = await toAnswering(players[0], room);
    const names = validNames(s.round!.question.id, 8);
    await Promise.all(players.map((p, i) => rpc(p, "bs_submit_answer", { p_room: room, p_text: names[i] })));
    const after = await state(players[3], room);
    expect(after.room.phase).toBe("REVEAL");
    expect(after.results!.filter((r) => r.verdict === "unique")).toHaveLength(8);
  });
});
