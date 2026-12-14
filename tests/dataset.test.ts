import { describe, expect, it } from "vitest";
import { buildDataset, MIN_ANSWERS } from "../scripts/build-data";
import pack from "@/generated/offline-pack.json";
import { readFileSync } from "node:fs";
import { CATEGORIES } from "@/lib/game/types";

describe("dataset", () => {
  const built = buildDataset();

  it("committed offline pack is up to date with data/sets (run npm run data)", () => {
    expect((pack as { version: string }).version).toBe(built.pack.version);
  });

  it("seed SQL is generated from the same dataset version", () => {
    const sql = readFileSync("supabase/generated/seed-data.sql", "utf8");
    expect(sql).toContain(`Dataset version ${built.pack.version}`);
  });

  it("has hundreds of questions and thousands of answers", () => {
    expect(built.pack.questions.length).toBeGreaterThanOrEqual(200);
    expect(Object.keys(built.pack.answers).length).toBeGreaterThanOrEqual(4000);
  });

  it("covers every category", () => {
    const cats = new Set(built.pack.questions.map((q) => q.category));
    for (const c of CATEGORIES) expect(cats.has(c.id), c.id).toBe(true);
  });

  it("every question has enough answers and every answer has a key", () => {
    for (const q of built.pack.questions) {
      expect(q.answerIds.length, q.id).toBeGreaterThanOrEqual(MIN_ANSWERS);
      for (const a of q.answerIds) expect(built.pack.aliases[a]?.length, a).toBeGreaterThan(0);
    }
  });

  it("every set cites a source with a license", () => {
    for (const sources of built.questionSources.values()) {
      for (const s of sources) {
        expect(s.url).toMatch(/^https:\/\//);
        expect(s.license.length).toBeGreaterThan(0);
      }
    }
  });
});
