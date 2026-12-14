/**
 * Local pass-and-play game state. Pure functions so it is easy to test and
 * to persist in LocalStorage. No network needed.
 */
import { normalizeAnswer } from "../game/normalize";
import { buildAliasIndex, disputeOutcome, scoreRound } from "../game/scoring";
import { clampSettings, pickQuestions, type GameSettings } from "../game/settings";
import type { OfflinePack, ScoredSubmission } from "../game/types";

export interface LocalPlayer {
  id: string;
  name: string;
  avatar: string;
}

export type LocalPhase =
  | "setup"
  | "question" // everyone looks at the question card
  | "pass" // cover screen: hand the phone to the next player
  | "answer" // one player types privately
  | "reveal" // all answers flip at once
  | "review" // vote on unverified answers
  | "scoreboard"
  | "gameover";

export interface LocalDispute {
  playerId: string; // whose answer is challenged
  approve: string[];
  reject: string[];
  status: "voting" | "approved" | "rejected";
}

export interface LocalState {
  version: 1;
  phase: LocalPhase;
  players: LocalPlayer[];
  settings: GameSettings;
  questionIds: string[];
  round: number; // 0-based
  turn: number; // index into players during answering
  turnEndsAt: number | null; // epoch ms
  answers: Record<string, string>;
  disputes: LocalDispute[];
  results: ScoredSubmission[][]; // finalized rounds
  current: ScoredSubmission[] | null; // current round's results (reveal/review)
  usedQuestionIds: string[];
}

export const newLocalState = (settings: GameSettings): LocalState => ({
  version: 1,
  phase: "setup",
  players: [],
  settings,
  questionIds: [],
  round: 0,
  turn: 0,
  turnEndsAt: null,
  answers: {},
  disputes: [],
  results: [],
  current: null,
  usedQuestionIds: [],
});

export function startGame(s: LocalState, pack: OfflinePack, rand = Math.random): LocalState {
  if (s.players.length < 2) throw new Error("Need at least 2 players");
  const settings = clampSettings(s.settings);
  const qs = pickQuestions(pack.questions, settings, s.players.length, new Set(s.usedQuestionIds), rand);
  return {
    ...s,
    settings,
    phase: "question",
    questionIds: qs.map((q) => q.id),
    usedQuestionIds: [...s.usedQuestionIds, ...qs.map((q) => q.id)],
    round: 0,
    turn: 0,
    answers: {},
    disputes: [],
    results: [],
    current: null,
    turnEndsAt: null,
  };
}

export const beginTurns = (s: LocalState): LocalState => ({ ...s, phase: "pass", turn: 0 });

export const startTurn = (s: LocalState, now = Date.now()): LocalState => ({
  ...s,
  phase: "answer",
  turnEndsAt: now + s.settings.answerSeconds * 1000,
});

/** Lock the current player's answer (also used when their timer expires). */
export function lockAnswer(s: LocalState, pack: OfflinePack, text: string): LocalState {
  const p = s.players[s.turn];
  if (!p || s.phase !== "answer" || p.id in s.answers) return s;
  const answers = { ...s.answers, [p.id]: text.trim().slice(0, 80) };
  const next = s.turn + 1;
  if (next < s.players.length) return { ...s, answers, turn: next, phase: "pass", turnEndsAt: null };
  return reveal({ ...s, answers, turnEndsAt: null }, pack);
}

function score(s: LocalState, pack: OfflinePack): ScoredSubmission[] {
  const q = pack.questions.find((x) => x.id === s.questionIds[s.round])!;
  const idx = buildAliasIndex(q.answerIds, pack.aliases);
  // An approval covers the answer text, so everyone who typed the same thing shares it.
  const approved = new Set(
    s.disputes.filter((d) => d.status === "approved").map((d) => normalizeAnswer(s.answers[d.playerId] ?? "")),
  );
  return scoreRound(
    s.players.map((p) => ({
      playerId: p.id,
      text: s.answers[p.id] ?? "",
      communityApproved: approved.has(normalizeAnswer(s.answers[p.id] ?? "")),
    })),
    idx,
  );
}

export function reveal(s: LocalState, pack: OfflinePack): LocalState {
  return { ...s, phase: "reveal", current: score(s, pack) };
}

export function openReview(s: LocalState): LocalState {
  const hasUnverified = s.current?.some((r) => r.verdict === "unverified");
  return hasUnverified ? { ...s, phase: "review" } : { ...s, phase: "scoreboard", results: [...s.results, s.current!] };
}

export function challenge(s: LocalState, playerId: string): LocalState {
  const key = normalizeAnswer(s.answers[playerId] ?? "");
  // one dispute per distinct answer text
  if (s.disputes.some((d) => normalizeAnswer(s.answers[d.playerId] ?? "") === key)) return s;
  return { ...s, disputes: [...s.disputes, { playerId, approve: [], reject: [], status: "voting" }] };
}

/** Everyone who typed the same text as the challenged answer. */
export function ownersOf(s: LocalState, disputePlayerId: string): string[] {
  const key = normalizeAnswer(s.answers[disputePlayerId] ?? "");
  return s.players.filter((p) => normalizeAnswer(s.answers[p.id] ?? "") === key).map((p) => p.id);
}

export function vote(
  s: LocalState,
  pack: OfflinePack,
  disputePlayerId: string,
  voterId: string,
  approve: boolean,
): LocalState {
  const owners = ownersOf(s, disputePlayerId);
  if (owners.includes(voterId)) return s; // can't vote on your own answer
  const disputes = s.disputes.map((d) => {
    if (d.playerId !== disputePlayerId || d.status !== "voting") return d;
    const a = d.approve.filter((x) => x !== voterId);
    const r = d.reject.filter((x) => x !== voterId);
    (approve ? a : r).push(voterId);
    const outcome = disputeOutcome(a.length, r.length, s.players.length - owners.length);
    return { ...d, approve: a, reject: r, status: outcome === "pending" ? "voting" : outcome } as LocalDispute;
  });
  const next = { ...s, disputes };
  return { ...next, current: score(next, pack) };
}

/** Close review: any dispute still voting is rejected; then show the scoreboard. */
export function finishReview(s: LocalState, pack: OfflinePack): LocalState {
  const disputes = s.disputes.map((d) => (d.status === "voting" ? { ...d, status: "rejected" as const } : d));
  const current = score({ ...s, disputes }, pack);
  return { ...s, disputes, current, phase: "scoreboard", results: [...s.results, current] };
}

export function nextRound(s: LocalState): LocalState {
  const round = s.round + 1;
  if (round >= s.questionIds.length) return { ...s, phase: "gameover" };
  return { ...s, round, phase: "question", answers: {}, disputes: [], current: null, turn: 0 };
}

export const rematch = (s: LocalState, pack: OfflinePack): LocalState => startGame({ ...s, phase: "setup" }, pack);

export const STORAGE_KEY = "bawal-sikat:local:v1";
