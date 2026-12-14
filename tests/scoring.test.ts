import { describe, expect, it } from "vitest";
import { normalizeAnswer } from "@/lib/game/normalize";
import { buildAliasIndex, disputeOutcome, matchAnswer, scoreRound } from "@/lib/game/scoring";

const aliases: Record<string, string[]> = {
  puregold: ["Puregold", "Puregold Price Club"].map(normalizeAnswer),
  sm: ["SM Supermarket", "SM"].map(normalizeAnswer),
  unimart: ["Unimart"].map(normalizeAnswer),
  hitop: ["Hi-Top Supermarket", "Hi-Top"].map(normalizeAnswer),
  savemore: ["Savemore Market", "Savemore"].map(normalizeAnswer),
};
const idx = buildAliasIndex(Object.keys(aliases), aliases);

describe("matchAnswer", () => {
  it("matches aliases and spelling variants to one canonical id", () => {
    expect(matchAnswer("puregold price club", idx)).toBe("puregold");
    expect(matchAnswer("PUREGOLD", idx)).toBe("puregold");
    expect(matchAnswer("sm", idx)).toBe("sm");
    expect(matchAnswer("Hi Top", idx)).toBe("hitop");
  });
  it("forgives a small typo on longer answers", () => {
    expect(matchAnswer("Puregol", idx)).toBe("puregold");
    expect(matchAnswer("Unimrat", idx)).toBe(null); // transposition = 2 edits, too many for 7 letters
    expect(matchAnswer("Unimar", idx)).toBe("unimart");
  });
  it("does not fuzzy-match short answers", () => {
    expect(matchAnswer("sn", idx)).toBe(null);
  });
  it("returns null for unknown or empty text", () => {
    expect(matchAnswer("Walmart", idx)).toBe(null);
    expect(matchAnswer("", idx)).toBe(null);
  });
});

describe("scoreRound", () => {
  it("gives 100 to unique valid answers and 0 to duplicates", () => {
    const r = scoreRound(
      [
        { playerId: "josh", text: "Puregold" },
        { playerId: "gian", text: "SM Supermarket" },
        { playerId: "uni", text: "sm" },
        { playerId: "niki", text: "Hi-Top" },
      ],
      idx,
    );
    const by = Object.fromEntries(r.map((x) => [x.playerId, x]));
    expect(by.josh).toMatchObject({ verdict: "unique", points: 100, answerId: "puregold" });
    expect(by.gian).toMatchObject({ verdict: "duplicate", points: 0, answerId: "sm" });
    expect(by.uni).toMatchObject({ verdict: "duplicate", points: 0 });
    expect(by.niki).toMatchObject({ verdict: "unique", points: 100 });
  });
  it("lets multiple players win a round", () => {
    const r = scoreRound(
      [
        { playerId: "a", text: "Puregold" },
        { playerId: "b", text: "Unimart" },
        { playerId: "c", text: "Savemore" },
      ],
      idx,
    );
    expect(r.every((x) => x.points === 100)).toBe(true);
  });
  it("marks blanks as blank and unknowns as unverified (0 points)", () => {
    const r = scoreRound(
      [
        { playerId: "a", text: "" },
        { playerId: "b", text: null },
        { playerId: "c", text: "Walmart" },
      ],
      idx,
    );
    expect(r.map((x) => x.verdict)).toEqual(["blank", "blank", "unverified"]);
    expect(r.every((x) => x.points === 0)).toBe(true);
  });
  it("scores community-approved answers and still detects duplicates among them", () => {
    const r = scoreRound(
      [
        { playerId: "a", text: "Ultra Mega", communityApproved: true },
        { playerId: "b", text: "Landers", communityApproved: true },
        { playerId: "c", text: "landers", communityApproved: true },
      ],
      buildAliasIndex([], {}),
    );
    expect(r[0]).toMatchObject({ verdict: "unique", points: 100, communityApproved: true });
    expect(r[1]).toMatchObject({ verdict: "duplicate", points: 0 });
    expect(r[2]).toMatchObject({ verdict: "duplicate", points: 0 });
  });
  it("an approved answer that matches a verified one counts as that answer", () => {
    const r = scoreRound(
      [
        { playerId: "a", text: "Puregold", communityApproved: true },
        { playerId: "b", text: "puregold" },
      ],
      idx,
    );
    expect(r.map((x) => x.verdict)).toEqual(["duplicate", "duplicate"]);
  });
});

describe("disputeOutcome", () => {
  it("needs a strict majority of eligible voters", () => {
    expect(disputeOutcome(2, 0, 3)).toBe("approved");
    expect(disputeOutcome(1, 0, 3)).toBe("pending");
    expect(disputeOutcome(1, 1, 2)).toBe("rejected"); // tie
    expect(disputeOutcome(2, 2, 4)).toBe("rejected"); // tie
    expect(disputeOutcome(3, 1, 4)).toBe("approved");
    expect(disputeOutcome(0, 0, 0)).toBe("rejected");
  });
});
