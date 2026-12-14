import type { Verdict } from "./types";

const LINES: Record<Verdict, string[]> = {
  unique: ["Ikaw lang!", "Ang lalim ng alam mo ah!", "Kakaiba ka talaga!", "Panalo!", "Lodi!"],
  duplicate: ["May kapareho ka!", "Masyadong sikat!", "Bawal sikat, eh!", "Same braincell?", "Gaya-gaya puto maya!"],
  invalid: ["Hindi tanggap!", "Ay, mali!", "Sablay!"],
  blank: ["Walang sagot?!", "Natulog ka ba?", "Ubos oras!"],
  unverified: ["Hmm, totoo ba 'yan?", "Para sa barkada ang desisyon!", "Botohan na!"],
};

export function expression(v: Verdict, seed = 0): string {
  const l = LINES[v];
  return l[Math.abs(seed) % l.length];
}

export const LOADING_LINES = ["Sandali lang...", "Teka lang...", "Hinihintay ang barkada..."];
