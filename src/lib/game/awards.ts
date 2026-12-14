export interface RoundResultLite {
  playerId: string;
  answerId: string | null;
  verdict: "unique" | "duplicate" | "invalid" | "blank" | "unverified";
  points: number;
}

export interface PlayerTotals {
  playerId: string;
  total: number;
  unique: number;
  duplicate: number;
  invalid: number; // invalid + unverified that stayed rejected
  blank: number;
}

export function totals(playerIds: string[], rounds: RoundResultLite[][]): PlayerTotals[] {
  const t = new Map<string, PlayerTotals>(
    playerIds.map((id) => [id, { playerId: id, total: 0, unique: 0, duplicate: 0, invalid: 0, blank: 0 }]),
  );
  for (const r of rounds)
    for (const s of r) {
      const p = t.get(s.playerId);
      if (!p) continue;
      p.total += s.points;
      if (s.verdict === "unique") p.unique++;
      else if (s.verdict === "duplicate") p.duplicate++;
      else if (s.verdict === "blank") p.blank++;
      else p.invalid++;
    }
  return [...t.values()].sort((a, b) => b.total - a.total);
}

export function winners(t: PlayerTotals[]): string[] {
  if (!t.length) return [];
  const top = Math.max(...t.map((x) => x.total));
  return t.filter((x) => x.total === top).map((x) => x.playerId);
}

export interface Award {
  id: "kakaiba" | "mainstream" | "encyclopedia" | "braincell";
  title: string;
  blurb: string;
  playerIds: string[];
}

function leaders(t: PlayerTotals[], score: (p: PlayerTotals) => number): string[] {
  const best = Math.max(0, ...t.map(score));
  if (best <= 0) return [];
  return t.filter((p) => score(p) === best).map((p) => p.playerId);
}

export function awards(playerIds: string[], rounds: RoundResultLite[][]): Award[] {
  const t = totals(playerIds, rounds);
  // Same Braincell: the pair who gave the same answer the most times.
  const pairs = new Map<string, number>();
  for (const r of rounds) {
    const byAnswer = new Map<string, string[]>();
    for (const s of r)
      if (s.answerId && s.verdict === "duplicate") {
        byAnswer.set(s.answerId, [...(byAnswer.get(s.answerId) ?? []), s.playerId]);
      }
    for (const ids of byAnswer.values()) {
      const sorted = [...ids].sort();
      for (let i = 0; i < sorted.length; i++)
        for (let j = i + 1; j < sorted.length; j++) {
          const k = `${sorted[i]}|${sorted[j]}`;
          pairs.set(k, (pairs.get(k) ?? 0) + 1);
        }
    }
  }
  let braincell: string[] = [];
  let bestPair = 0;
  for (const [k, n] of pairs) {
    if (n > bestPair) {
      bestPair = n;
      braincell = k.split("|");
    }
  }
  const list: Award[] = [
    { id: "kakaiba", title: "Pinaka-Kakaiba", blurb: "Most unique answers", playerIds: leaders(t, (p) => p.unique) },
    { id: "mainstream", title: "Mr./Ms. Mainstream", blurb: "Most duplicate answers", playerIds: leaders(t, (p) => p.duplicate) },
    { id: "encyclopedia", title: "Walking Encyclopedia", blurb: "Most valid answers overall", playerIds: leaders(t, (p) => p.unique + p.duplicate) },
    { id: "braincell", title: "Same Braincell", blurb: bestPair ? `Matched answers ${bestPair}×` : "Nobody matched!", playerIds: braincell },
  ];
  return list.filter((a) => a.playerIds.length > 0);
}
