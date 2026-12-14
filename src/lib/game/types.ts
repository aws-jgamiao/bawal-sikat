export const CATEGORIES = [
  { id: "ph-geography", label: "Philippine Geography", emoji: "🏝️" },
  { id: "food", label: "Pagkaing Pinoy", emoji: "🍲" },
  { id: "groceries", label: "Groceries & Supermarkets", emoji: "🛒" },
  { id: "brands", label: "Brands & Businesses", emoji: "🏷️" },
  { id: "restaurants", label: "Restaurants", emoji: "🍔" },
  { id: "malls", label: "Shopping Malls", emoji: "🛍️" },
  { id: "entertainment", label: "Entertainment", emoji: "📺" },
  { id: "opm", label: "OPM", emoji: "🎤" },
  { id: "celebrities", label: "Sikat na Pinoy", emoji: "⭐" },
  { id: "laro", label: "Larong Pinoy", emoji: "🪀" },
  { id: "general", label: "General Knowledge", emoji: "💡" },
  { id: "world", label: "World Geography", emoji: "🌏" },
  { id: "animals", label: "Animals", emoji: "🐃" },
  { id: "science", label: "Science", emoji: "🔬" },
  { id: "sports", label: "Sports", emoji: "🏀" },
  { id: "gaming", label: "Gaming", emoji: "🎮" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];
export type Difficulty = "easy" | "medium" | "hard";

export interface SourceRef {
  title: string;
  url: string;
  license: string;
}

/** One canonical answer inside the bundled/offline pack. */
export interface PackAnswer {
  id: string; // canonical answer id, e.g. "ph-province:cebu"
  name: string; // display name
}

export interface PackQuestion {
  id: string;
  category: CategoryId;
  prompt: string;
  difficulty: Difficulty;
  answerIds: string[];
}

/** The offline pack shipped to the browser for Play Local. */
export interface OfflinePack {
  version: string;
  answers: Record<string, PackAnswer>;
  /** normalized alias key -> canonical answer id, per answer */
  aliases: Record<string, string[]>; // answerId -> normalized keys
  questions: PackQuestion[];
}

export type Verdict = "unique" | "duplicate" | "invalid" | "blank" | "unverified";

export interface ScoredSubmission {
  playerId: string;
  text: string;
  answerId: string | null; // canonical id, or "community:<key>" for approved
  verdict: Verdict;
  points: number;
  communityApproved?: boolean;
}

export const POINTS_UNIQUE = 100;
