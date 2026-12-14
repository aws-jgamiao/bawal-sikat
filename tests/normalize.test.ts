import { describe, expect, it } from "vitest";
import { levenshtein, normalizeAnswer, typoAllowance } from "@/lib/game/normalize";

describe("normalizeAnswer", () => {
  it("collapses case, spaces and punctuation", () => {
    expect(normalizeAnswer("Hi-Top")).toBe("hitop");
    expect(normalizeAnswer("  hi top ")).toBe("hitop");
    expect(normalizeAnswer("HITOP!!")).toBe("hitop");
  });
  it("strips accents and special letters", () => {
    expect(normalizeAnswer("Parañaque")).toBe("paranaque");
    expect(normalizeAnswer("Polvorón")).toBe("polvoron");
    expect(normalizeAnswer("Bichon Frisé")).toBe("bichonfrise");
    expect(normalizeAnswer("Ærø")).toBe("aero");
    expect(normalizeAnswer("Straße")).toBe("strasse");
  });
  it("treats & and + as 'and' and drops a leading 'the'", () => {
    expect(normalizeAnswer("S&R")).toBe(normalizeAnswer("S and R"));
    expect(normalizeAnswer("The Marketplace")).toBe("marketplace");
    expect(normalizeAnswer("Theodore")).toBe("theodore");
  });
  it("returns empty for blank or symbol-only input", () => {
    expect(normalizeAnswer("")).toBe("");
    expect(normalizeAnswer("   ")).toBe("");
    expect(normalizeAnswer("?!")).toBe("");
  });
});

describe("levenshtein", () => {
  it("measures edits", () => {
    expect(levenshtein("jollibee", "jolibee")).toBe(1);
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("same", "same")).toBe(0);
  });
  it("caps early", () => {
    expect(levenshtein("abcdefgh", "zzzzzzzz", 2)).toBe(3);
  });
  it("forgives more typos for longer answers", () => {
    expect(typoAllowance(4)).toBe(0);
    expect(typoAllowance(6)).toBe(1);
    expect(typoAllowance(12)).toBe(2);
  });
});
