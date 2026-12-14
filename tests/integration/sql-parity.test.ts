import { describe, expect, it } from "vitest";
import { normalizeAnswer } from "@/lib/game/normalize";
import { enabled, lit, sql } from "./helpers";

const SAMPLES = [
  "Bulacan",
  "  The Beatles ",
  "Hi-Top",
  "Ñoño & Co.",
  "Mang Inasal + Jollibee",
  "Ærø Bøllé",
  "Straße",
  "Łódź",
  "Þórshöfn",
  "Crème brûlée",
  "theater",
  "the",
  "!!!",
  "Pokémon",
  "Sto. Niño",
  "100% Pinoy",
  "İstanbul",
];

describe.skipIf(!enabled)("SQL normalization matches TypeScript", () => {
  it("bs_norm == normalizeAnswer", () => {
    const out = sql(`select bs_norm(x) from unnest(array[${SAMPLES.map(lit).join(",")}]) with ordinality t(x, i) order by i`)
      .split("\n");
    expect(out.map((s) => s)).toEqual(SAMPLES.map((s) => normalizeAnswer(s)));
  });

  it("every alias in the dataset is already normalized the same way", () => {
    expect(sql("select count(*) from answer_aliases where alias_key <> bs_norm(alias_key)")).toBe("0");
  });
});
