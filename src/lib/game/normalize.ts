/**
 * Answer normalization. The SQL function `bs_normalize` in supabase/migrations
 * mirrors this exactly; tests/sql-parity.test.ts keeps them in sync.
 *
 * Rules (in order):
 *  1. lowercase
 *  2. strip diacritics (ñ -> n, é -> e, ø -> o, æ -> ae, ß -> ss, ...)
 *  3. "&" and "+" become "and"
 *  4. a leading "the " is dropped
 *  5. every character that is not a-z or 0-9 is removed (spaces too)
 *
 * So "Hi-Top", "hi top" and "HITOP" all become "hitop".
 */
const SPECIAL: Record<string, string> = {
  ø: "o",
  æ: "ae",
  œ: "oe",
  ß: "ss",
  đ: "d",
  ð: "d",
  ł: "l",
  þ: "th",
  ı: "i",
};

export function normalizeAnswer(input: string): string {
  let s = (input ?? "").toLowerCase();
  s = s.normalize("NFD").replace(/\p{M}+/gu, "");
  s = s.replace(/[øæœßđðłþı]/g, (c) => SPECIAL[c] ?? c);
  s = s.replace(/[&+]/g, " and ");
  s = s.trim().replace(/^the\s+/, "");
  s = s.replace(/[^a-z0-9]/g, "");
  return s;
}

/** Classic Levenshtein distance, capped for speed. */
export function levenshtein(a: string, b: string, cap = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** How many typos we forgive for a key of this length. */
export function typoAllowance(keyLength: number): number {
  if (keyLength >= 10) return 2;
  if (keyLength >= 5) return 1;
  return 0;
}
