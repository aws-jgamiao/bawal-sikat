/**
 * Builds both game datasets from the single source of truth in data/sets/.
 *
 *   data/sets/**\/*.json  ->  src/generated/offline-pack.json   (Play Local, bundled)
 *                         ->  supabase/generated/seed-data.sql  (online, server-only)
 *                         ->  data/REPORT.md                    (counts and warnings)
 *
 * Run: npm run data
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeAnswer } from "../src/lib/game/normalize";
import { CATEGORIES, type Difficulty, type OfflinePack, type PackQuestion } from "../src/lib/game/types";
import { slug, type Item, type SetFile } from "./sources/common";

export const MIN_ANSWERS = 5;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".json") ? [p] : [];
  });
}

interface BuiltAnswer {
  id: string;
  name: string;
  setId: string;
  keys: string[];
  tags: string[];
}

export function difficultyFor(count: number): Difficulty {
  if (count >= 60) return "easy";
  if (count >= 20) return "medium";
  return "hard";
}

export function buildDataset(root = "data/sets") {
  const files = walk(root).sort();
  const warnings: string[] = [];
  const answers = new Map<string, BuiltAnswer>();
  const questions: PackQuestion[] = [];
  const questionSources = new Map<string, SetFile["sources"]>();
  const categoryIds = new Set<string>(CATEGORIES.map((c) => c.id));
  const setIds = new Set<string>();

  for (const file of files) {
    const set: SetFile = JSON.parse(readFileSync(file, "utf8"));
    if (setIds.has(set.id)) throw new Error(`${file}: duplicate set id ${set.id}`);
    setIds.add(set.id);
    if (!categoryIds.has(set.category)) throw new Error(`${file}: unknown category ${set.category}`);
    if (!set.sources?.length) throw new Error(`${file}: every set needs at least one source`);

    const setAnswers: BuiltAnswer[] = [];
    for (const raw of set.items as Item[]) {
      const item =
        typeof raw === "string"
          ? { name: raw, aliases: [] as string[], tags: [] as string[] }
          : Array.isArray(raw)
            ? { name: raw[0], aliases: raw.slice(1), tags: [] as string[] }
            : { aliases: [], tags: [], ...raw };
      const id = `${set.id}:${"key" in item && item.key ? item.key : slug(item.name)}`;
      if (answers.has(id)) throw new Error(`${file}: duplicate answer id ${id}`);
      const keys = [...new Set([item.name, ...(item.aliases ?? [])].map(normalizeAnswer))].filter(
        Boolean,
      );
      const a: BuiltAnswer = { id, name: item.name, setId: set.id, keys, tags: item.tags ?? [] };
      answers.set(id, a);
      setAnswers.push(a);
    }

    for (const q of set.questions) {
      const qid = q.id;
      if (questions.some((x) => x.id === qid)) throw new Error(`${file}: duplicate question ${qid}`);
      const matched = setAnswers.filter((a) => (q.tags ?? []).every((t) => a.tags.includes(t)));
      // Alias collisions inside one question: the same typed text would map to
      // two different answers. Keep it on the first and warn.
      const seen = new Map<string, string>();
      for (const a of matched) {
        for (const k of a.keys) {
          const other = seen.get(k);
          if (other && other !== a.id) {
            warnings.push(`${qid}: "${k}" matches both ${other} and ${a.id} (kept first)`);
          } else seen.set(k, a.id);
        }
      }
      if (matched.length < MIN_ANSWERS) {
        warnings.push(`${qid}: only ${matched.length} answers, dropped (minimum ${MIN_ANSWERS})`);
        continue;
      }
      questions.push({
        id: qid,
        category: set.category as PackQuestion["category"],
        prompt: q.prompt,
        difficulty: q.difficulty ?? difficultyFor(matched.length),
        answerIds: matched.map((a) => a.id),
      });
      questionSources.set(qid, set.sources);
    }
  }

  const used = new Set(questions.flatMap((q) => q.answerIds));
  const pack: OfflinePack = {
    version: "",
    answers: {},
    aliases: {},
    questions,
  };
  for (const id of used) {
    const a = answers.get(id)!;
    pack.answers[id] = { id, name: a.name };
    pack.aliases[id] = a.keys;
  }
  pack.version = createHash("sha256").update(JSON.stringify(pack)).digest("hex").slice(0, 12);
  return { pack, answers, warnings, questionSources, files };
}

const sqlStr = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Seed SQL: compact JSON payloads expanded server-side, so the file stays small. */
export function toSeedSql(pack: OfflinePack): string {
  const qs = pack.questions.map((q) => ({
    id: q.id,
    c: q.category,
    p: q.prompt,
    d: q.difficulty,
  }));
  const as = Object.values(pack.answers).map((a) => ({ id: a.id, n: a.name }));
  const al = Object.entries(pack.aliases).flatMap(([id, keys]) => keys.map((k) => ({ a: id, k })));
  const qa = pack.questions.flatMap((q) => q.answerIds.map((a) => ({ q: q.id, a })));
  const j = (v: unknown) => sqlStr(JSON.stringify(v));
  return `-- Generated by scripts/build-data.ts from data/sets. Do not edit by hand.
-- Dataset version ${pack.version}: ${qs.length} questions, ${as.length} answers, ${al.length} aliases.
begin;
delete from public.question_answers;
delete from public.answer_aliases;
delete from public.questions where id not in (select distinct question_id from public.rounds);
delete from public.answers where id not in (select distinct answer_id from public.submissions where answer_id is not null);

insert into public.questions (id, category, prompt, difficulty)
select x.id, x.c, x.p, x.d from jsonb_to_recordset(${j(qs)}::jsonb) as x(id text, c text, p text, d text)
on conflict (id) do update set category = excluded.category, prompt = excluded.prompt, difficulty = excluded.difficulty, active = true;
update public.questions set active = false where id not in (select x.id from jsonb_to_recordset(${j(qs.map((q) => ({ id: q.id })))}::jsonb) as x(id text));

insert into public.answers (id, name)
select x.id, x.n from jsonb_to_recordset(${j(as)}::jsonb) as x(id text, n text)
on conflict (id) do update set name = excluded.name;

insert into public.answer_aliases (answer_id, alias_key)
select x.a, x.k from jsonb_to_recordset(${j(al)}::jsonb) as x(a text, k text)
on conflict do nothing;

insert into public.question_answers (question_id, answer_id)
select x.q, x.a from jsonb_to_recordset(${j(qa)}::jsonb) as x(q text, a text)
on conflict do nothing;

insert into public.dataset_meta (id, version, built_at) values (1, ${sqlStr(pack.version)}, now())
on conflict (id) do update set version = excluded.version, built_at = excluded.built_at;
commit;
`;
}

function report(
  pack: OfflinePack,
  warnings: string[],
  questionSources: Map<string, SetFile["sources"]>,
): string {
  const byCat = new Map<string, { q: number; a: Set<string> }>();
  for (const q of pack.questions) {
    const e = byCat.get(q.category) ?? { q: 0, a: new Set() };
    e.q++;
    q.answerIds.forEach((a) => e.a.add(a));
    byCat.set(q.category, e);
  }
  const aliasCount = Object.values(pack.aliases).reduce((n, k) => n + k.length, 0);
  const sources = new Map<string, string>();
  for (const list of questionSources.values())
    for (const s of list) sources.set(s.url, `${s.title} (${s.license})`);
  const diff = { easy: 0, medium: 0, hard: 0 };
  pack.questions.forEach((q) => diff[q.difficulty]++);
  return [
    "# Dataset report",
    "",
    `Version \`${pack.version}\`: **${pack.questions.length} questions**, **${Object.keys(pack.answers).length} verified answers**, ${aliasCount} accepted spellings.`,
    "",
    `Difficulty: ${diff.easy} easy, ${diff.medium} medium, ${diff.hard} hard.`,
    "",
    "| Category | Questions | Answers |",
    "|---|---:|---:|",
    ...CATEGORIES.map((c) => {
      const e = byCat.get(c.id);
      return `| ${c.label} | ${e?.q ?? 0} | ${e?.a.size ?? 0} |`;
    }),
    "",
    "## Sources",
    "",
    ...[...sources].sort().map(([url, t]) => `- ${t}: ${url}`),
    "",
    `## Warnings (${warnings.length})`,
    "",
    ...warnings.map((w) => `- ${w}`),
    "",
  ].join("\n");
}

if (process.argv[1]?.endsWith("build-data.ts")) {
  const { pack, warnings, questionSources } = buildDataset();
  mkdirSync("src/generated", { recursive: true });
  mkdirSync("supabase/generated", { recursive: true });
  writeFileSync("src/generated/offline-pack.json", JSON.stringify(pack));
  writeFileSync("supabase/generated/seed-data.sql", toSeedSql(pack));
  writeFileSync("data/REPORT.md", report(pack, warnings, questionSources));
  const srcs = new Map<string, { title: string; url: string; license: string }>();
  for (const list of questionSources.values()) for (const s of list) srcs.set(s.url, s);
  writeFileSync(
    "src/generated/dataset-sources.json",
    JSON.stringify({
      version: pack.version,
      questions: pack.questions.length,
      answers: Object.keys(pack.answers).length,
      sources: [...srcs.values()].sort((a, b) => a.title.localeCompare(b.title)),
    }, null, 1),
  );
  console.log(
    `dataset ${pack.version}: ${pack.questions.length} questions, ${Object.keys(pack.answers).length} answers, ${warnings.length} warnings`,
  );
}
