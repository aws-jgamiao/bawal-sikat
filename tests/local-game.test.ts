import { describe, expect, it } from "vitest";
import pack from "@/generated/offline-pack.json";
import type { OfflinePack } from "@/lib/game/types";
import { DEFAULT_SETTINGS } from "@/lib/game/settings";
import * as G from "@/lib/local/localGame";

const P = pack as unknown as OfflinePack;
const players = [
  { id: "a", name: "Josh", avatar: "tigre" },
  { id: "b", name: "Gian", avatar: "pusa" },
  { id: "c", name: "Uni", avatar: "palaka" },
  { id: "d", name: "Niki", avatar: "oso" },
];

function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function playRound(s: G.LocalState, texts: string[]) {
  s = G.beginTurns(s);
  for (const t of texts) {
    s = G.startTurn(s, 0);
    s = G.lockAnswer(s, P, t);
  }
  return s;
}

describe("local pass-and-play", () => {
  const base = { ...G.newLocalState({ ...DEFAULT_SETTINGS, rounds: 3, categories: ["groceries"] }), players };

  it("picks the requested number of questions", () => {
    const s = G.startGame(base, P, seeded());
    expect(s.questionIds.length).toBeGreaterThanOrEqual(1);
    expect(s.phase).toBe("question");
  });

  it("scores a round with unique, duplicate and unverified answers", () => {
    let s = G.startGame({ ...base, settings: { ...base.settings, rounds: 1 } }, P, seeded());
    expect(s.questionIds[0]).toBe("grocery-chain-any");
    s = playRound(s, ["Puregold", "puregold price club", "Hi Top", "Walmart"]);
    expect(s.phase).toBe("reveal");
    const v = Object.fromEntries(s.current!.map((r) => [r.playerId, r.verdict]));
    expect(v).toEqual({ a: "duplicate", b: "duplicate", c: "unique", d: "unverified" });
  });

  it("does not let a player answer twice", () => {
    let s = G.startGame({ ...base, settings: { ...base.settings, rounds: 1 } }, P, seeded());
    s = G.beginTurns(s);
    s = G.startTurn(s, 0);
    const after = G.lockAnswer(s, P, "Puregold");
    expect(after.turn).toBe(1);
    expect(G.lockAnswer({ ...after, turn: 0, phase: "answer" }, P, "SM")).toMatchObject({ answers: { a: "Puregold" } });
  });

  it("community approval needs a strict majority and excludes the submitter", () => {
    let s = G.startGame({ ...base, settings: { ...base.settings, rounds: 1 } }, P, seeded());
    s = playRound(s, ["Walmart", "Puregold", "SM", "Hi-Top"]);
    s = G.openReview(s);
    expect(s.phase).toBe("review");
    s = G.challenge(s, "a");
    s = G.vote(s, P, "a", "a", true); // own vote ignored
    expect(s.disputes[0].approve).toEqual([]);
    s = G.vote(s, P, "a", "b", true);
    expect(s.disputes[0].status).toBe("voting"); // 1 of 3
    s = G.vote(s, P, "a", "c", true);
    expect(s.disputes[0].status).toBe("approved"); // 2 of 3
    expect(s.current!.find((r) => r.playerId === "a")).toMatchObject({ verdict: "unique", points: 100, communityApproved: true });
  });

  it("ties are rejected and unresolved disputes are rejected at the end", () => {
    let s = G.startGame({ ...base, players: players.slice(0, 3), settings: { ...base.settings, rounds: 1 } }, P, seeded());
    s = playRound(s, ["Walmart", "Puregold", "SM"]);
    s = G.openReview(G.challenge(G.openReview(s), "a"));
    s = G.vote(s, P, "a", "b", true);
    s = G.vote(s, P, "a", "c", false);
    expect(s.disputes[0].status).toBe("rejected");
    s = G.finishReview(s, P);
    expect(s.results[0].find((r) => r.playerId === "a")!.points).toBe(0);
  });

  it("an approved answer typed by two players is a duplicate, and both owners are excluded from voting", () => {
    let s = G.startGame({ ...base, settings: { ...base.settings, rounds: 1 } }, P, seeded());
    s = playRound(s, ["Walmart", "walmart", "SM", "Hi-Top"]);
    s = G.challenge(G.openReview(s), "a");
    s = G.vote(s, P, "a", "b", true); // b also typed it: ignored
    expect(s.disputes[0].approve).toEqual([]);
    s = G.vote(s, P, "a", "c", true);
    s = G.vote(s, P, "a", "d", true);
    expect(s.disputes[0].status).toBe("approved");
    const r = Object.fromEntries(s.current!.map((x) => [x.playerId, x.verdict]));
    expect(r.a).toBe("duplicate");
    expect(r.b).toBe("duplicate");
  });

  it("runs to game over and supports a rematch with fresh questions", () => {
    let s = G.startGame({ ...base, settings: { ...base.settings, categories: ["food", "world"], rounds: 3 } }, P, seeded(7));
    const first = [...s.questionIds];
    for (let i = 0; i < 3; i++) {
      s = playRound(s, ["Adobo", "Sinigang", "Japan", ""]);
      s = G.openReview(s);
      if (s.phase === "review") s = G.finishReview(s, P);
      s = G.nextRound(s);
    }
    expect(s.phase).toBe("gameover");
    expect(s.results.length).toBe(3);
    const again = G.rematch(s, P);
    expect(again.phase).toBe("question");
    expect(again.results).toEqual([]);
    expect(again.questionIds.some((q) => first.includes(q))).toBe(false);
  });
});
