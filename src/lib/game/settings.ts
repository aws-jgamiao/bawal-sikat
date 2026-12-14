import { CATEGORIES, type CategoryId, type Difficulty, type PackQuestion } from "./types";

export type DifficultyChoice = Difficulty | "mixed";

export interface GameSettings {
  rounds: number;
  answerSeconds: number;
  categories: CategoryId[];
  maxPlayers: number;
  difficulty: DifficultyChoice;
}

export const ROUND_CHOICES = [3, 5, 8, 10, 15];
export const TIME_CHOICES = [15, 20, 30, 45, 60];
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 20;

export const DEFAULT_SETTINGS: GameSettings = {
  rounds: 8,
  answerSeconds: 30,
  categories: CATEGORIES.map((c) => c.id),
  maxPlayers: 12,
  difficulty: "mixed",
};

export function clampSettings(s: Partial<GameSettings>): GameSettings {
  const cats = (s.categories ?? DEFAULT_SETTINGS.categories).filter((c) =>
    CATEGORIES.some((x) => x.id === c),
  );
  return {
    rounds: Math.min(20, Math.max(1, Math.round(s.rounds ?? DEFAULT_SETTINGS.rounds))),
    answerSeconds: Math.min(120, Math.max(10, Math.round(s.answerSeconds ?? DEFAULT_SETTINGS.answerSeconds))),
    categories: cats.length ? cats : DEFAULT_SETTINGS.categories,
    maxPlayers: Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(s.maxPlayers ?? DEFAULT_SETTINGS.maxPlayers))),
    difficulty: (["easy", "medium", "hard", "mixed"] as const).includes(s.difficulty as DifficultyChoice)
      ? (s.difficulty as DifficultyChoice)
      : "mixed",
  };
}

/** Enough answers that a room this size can realistically all be unique. */
export const minAnswersFor = (players: number) => Math.max(5, Math.ceil(players * 1.5));

/** Mirrors SQL bs_pick_questions: same filters, relaxing them if the pool is too small. */
export function eligibleQuestions(
  questions: Pick<PackQuestion, "id" | "category" | "difficulty" | "answerIds">[],
  settings: GameSettings,
  players: number,
) {
  const inCats = questions.filter((q) => settings.categories.includes(q.category));
  const steps = [
    (q: (typeof inCats)[number]) =>
      (settings.difficulty === "mixed" || q.difficulty === settings.difficulty) &&
      q.answerIds.length >= minAnswersFor(players),
    (q: (typeof inCats)[number]) => q.answerIds.length >= minAnswersFor(players),
    () => true,
  ];
  for (const ok of steps) {
    const pool = inCats.filter(ok);
    if (pool.length >= settings.rounds) return pool;
  }
  return inCats.length ? inCats : questions;
}

export function shuffle<T>(arr: T[], rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Pick N questions, spreading them across categories. */
export function pickQuestions<T extends Pick<PackQuestion, "id" | "category" | "difficulty" | "answerIds">>(
  questions: T[],
  settings: GameSettings,
  players: number,
  exclude: Set<string> = new Set(),
  rand = Math.random,
): T[] {
  let pool = eligibleQuestions(questions, settings, players) as T[];
  const fresh = pool.filter((q) => !exclude.has(q.id));
  if (fresh.length >= settings.rounds) pool = fresh;
  const byCat = new Map<string, T[]>();
  for (const q of shuffle(pool, rand)) {
    const list = byCat.get(q.category) ?? [];
    list.push(q);
    byCat.set(q.category, list);
  }
  const cats = shuffle([...byCat.keys()], rand);
  const out: T[] = [];
  while (out.length < settings.rounds && cats.some((c) => byCat.get(c)!.length)) {
    for (const c of cats) {
      const q = byCat.get(c)!.shift();
      if (q) out.push(q);
      if (out.length >= settings.rounds) break;
    }
  }
  return out;
}
