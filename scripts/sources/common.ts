import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type Item =
  | string
  | [string, ...string[]]
  | { name: string; aliases?: string[]; tags?: string[]; key?: string };

export interface SetQuestion {
  id: string;
  prompt: string;
  /** only items carrying ALL of these tags count */
  tags?: string[];
  difficulty?: "easy" | "medium" | "hard";
}

export interface SetFile {
  id: string;
  category: string;
  description?: string;
  sources: { title: string; url: string; license: string }[];
  items: Item[];
  questions: SetQuestion[];
}

export function writeSet(path: string, set: SetFile) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(set, null, 1) + "\n");
  console.log(`wrote ${path}: ${set.items.length} items, ${set.questions.length} questions`);
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function firstLetter(name: string): string {
  const n = name
    .replace(/^(the|city of|island garden city of|science city of)\s+/i, "")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "");
  return n[0]?.toUpperCase() ?? "";
}
