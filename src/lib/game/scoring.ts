import { levenshtein, normalizeAnswer, typoAllowance } from "./normalize";
import { POINTS_UNIQUE, type ScoredSubmission, type Verdict } from "./types";

/** key -> answerId index for one question. */
export type AliasIndex = Map<string, string>;

export function buildAliasIndex(
  answerIds: string[],
  aliasesByAnswer: Record<string, string[]>,
): AliasIndex {
  const idx: AliasIndex = new Map();
  for (const id of answerIds) {
    for (const key of aliasesByAnswer[id] ?? []) {
      if (!idx.has(key)) idx.set(key, id);
    }
  }
  return idx;
}

/**
 * Resolve typed text to a canonical answer id.
 * Exact normalized match first, then a forgiving typo match that must be
 * unambiguous (exactly one answer at the best distance).
 * Mirrors SQL `bs_match_answer`.
 */
export function matchAnswer(text: string, index: AliasIndex): string | null {
  const key = normalizeAnswer(text);
  if (!key) return null;
  const exact = index.get(key);
  if (exact) return exact;
  const allowance = typoAllowance(key.length);
  if (allowance === 0) return null;
  let best = allowance + 1;
  let bestIds = new Set<string>();
  for (const [alias, id] of index) {
    if (alias.length < 5) continue; // never fuzzy-match very short aliases
    const d = levenshtein(key, alias, allowance);
    if (d < best) {
      best = d;
      bestIds = new Set([id]);
    } else if (d === best) {
      bestIds.add(id);
    }
  }
  if (best <= allowance && bestIds.size === 1) return [...bestIds][0];
  return null;
}

export interface RawSubmission {
  playerId: string;
  text: string | null;
  /** set when the community approved this unverified answer */
  communityApproved?: boolean;
}

/**
 * Score one round. Server-side SQL `bs_score_round` implements the same rules:
 *  - valid & unique canonical id: 100
 *  - valid but shared: 0 (duplicate)
 *  - unknown text: unverified (0 until approved by vote)
 *  - community-approved text is keyed by its normalized text, so two players
 *    with the same approved answer are duplicates of each other
 *  - blank: 0
 */
export function scoreRound(
  subs: RawSubmission[],
  index: AliasIndex,
): ScoredSubmission[] {
  const resolved = subs.map((s) => {
    const text = (s.text ?? "").trim();
    if (!text || !normalizeAnswer(text)) {
      return { s, text, answerId: null as string | null, base: "blank" as Verdict };
    }
    const id = matchAnswer(text, index);
    if (id) return { s, text, answerId: id, base: "valid" as const };
    if (s.communityApproved) {
      return {
        s,
        text,
        answerId: `community:${normalizeAnswer(text)}`,
        base: "valid" as const,
      };
    }
    return { s, text, answerId: null, base: "unverified" as Verdict };
  });

  const counts = new Map<string, number>();
  for (const r of resolved) {
    if (r.base === "valid" && r.answerId) {
      counts.set(r.answerId, (counts.get(r.answerId) ?? 0) + 1);
    }
  }

  return resolved.map((r) => {
    if (r.base === "valid" && r.answerId) {
      const unique = counts.get(r.answerId) === 1;
      return {
        playerId: r.s.playerId,
        text: r.text,
        answerId: r.answerId,
        verdict: unique ? "unique" : "duplicate",
        points: unique ? POINTS_UNIQUE : 0,
        communityApproved: r.answerId.startsWith("community:"),
      };
    }
    return {
      playerId: r.s.playerId,
      text: r.text,
      answerId: null,
      verdict: r.base as Verdict,
      points: 0,
    };
  });
}

/**
 * Dispute rule: approved only with a strict majority of eligible voters
 * (everyone connected except the submitter). Ties are rejected.
 */
export function disputeOutcome(
  approve: number,
  reject: number,
  eligible: number,
): "approved" | "rejected" | "pending" {
  if (eligible <= 0) return "rejected";
  if (approve * 2 > eligible) return "approved";
  if (reject * 2 >= eligible) return "rejected";
  if (approve + reject >= eligible) return "rejected";
  return "pending";
}
