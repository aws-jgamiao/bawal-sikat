/**
 * Writes supabase/bawal-sikat-setup.sql: every migration followed by the
 * verified dataset, as ONE file to paste into the Supabase SQL editor.
 * Safe to run again: it upgrades the schema and refreshes the dataset.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const migDir = join(root, "supabase/migrations");
const migrations = readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();
const seed = readFileSync(join(root, "supabase/generated/seed-data.sql"), "utf8");
const version = /dataset version ([0-9a-f]+)/i.exec(seed)?.[1] ?? "unknown";

const parts = [
  `-- Bawal Sikat! one-file database setup (dataset ${version}).`,
  `-- Paste all of this into Supabase > SQL Editor > New query, then press Run.`,
  `-- It can be run again later to upgrade; existing rooms are kept.`,
  `-- Before playing: Authentication > Sign In / Providers > enable "Allow anonymous sign-ins".`,
  "",
  ...migrations.map((f) => `-- ===== ${f} =====\n${readFileSync(join(migDir, f), "utf8")}`),
  `-- ===== verified answer dataset =====\n${seed}`,
];
const out = join(root, "supabase/bawal-sikat-setup.sql");
writeFileSync(out, parts.join("\n"));
console.log(`wrote ${out} (${(Buffer.byteLength(parts.join("\n")) / 1024).toFixed(0)} KB)`);
