// Real multiplayer end-to-end test: three independent browser sessions (each its own
// anonymous guest) play an online game through the UI against a real Supabase.
//
//   BASE=http://localhost:3100 DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//   SHOTS=/tmp/shots node tests/e2e/online.mjs
//
// DB is only used to look up valid answers for whatever question was picked.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const BASE = process.env.BASE ?? "http://localhost:3100";
const DB = process.env.DB;
const SHOTS = process.env.SHOTS ?? "/tmp/shots";
mkdirSync(SHOTS, { recursive: true });

const sql = (q) => execFileSync("psql", [DB, "-At", "-c", q], { encoding: "utf8" }).trim();
const lit = (s) => `'${s.replace(/'/g, "''")}'`;
const validFor = (prompt, n) =>
  sql(`select a.name from questions q join question_answers qa on qa.question_id = q.id join answers a on a.id = qa.answer_id
       where q.prompt = ${lit(prompt)} order by a.id limit ${n}`).split("\n");

let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failures++;
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const errors = [];
async function player(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  return { name, ctx, page };
}
const visible = (loc) => loc.waitFor({ timeout: 8000 }).then(() => true, () => false);
const shot = (p, n) => p.page.screenshot({ path: `${SHOTS}/online-${n}.png`, fullPage: true });
const prompt = (p) => p.page.locator("h2.font-display.text-3xl").first().innerText({ timeout: 20000 });

async function fillProfile(p, nick, avatarLabel) {
  await p.page.getByPlaceholder("Your nickname").fill(nick);
  if (avatarLabel) await p.page.getByRole("radio", { name: avatarLabel }).click();
}

try {
  const host = await player("Host");
  const ana = await player("Ana");
  const ben = await player("Ben");

  // --- create
  await host.page.goto(`${BASE}/create`);
  await fillProfile(host, "Josh");
  await host.page.getByRole("button", { name: "3", exact: true }).click(); // 3 rounds
  await host.page.getByRole("button", { name: "15s" }).click();
  await host.page.getByRole("button", { name: /Create Room/ }).click();
  await host.page.waitForURL(/\/room\?code=\d{6}/);
  const code = new URL(host.page.url()).searchParams.get("code");
  check(/^\d{6}$/.test(code), `room created with code ${code}`);
  await host.page.getByText("Share your room code with your barkada!").waitFor();

  // --- join by invite link and by typed code
  await ana.page.goto(`${BASE}/join?code=${code}`);
  await fillProfile(ana, "Ana", "Pusa");
  await ana.page.getByRole("button", { name: /Join Room/ }).click();
  await ana.page.waitForURL(/\/room\?code=/);

  await ben.page.goto(`${BASE}/join`);
  await ben.page.getByLabel("Room code").fill(code);
  await fillProfile(ben, "josh"); // duplicate nickname
  await ben.page.getByRole("button", { name: /Join Room/ }).click();
  check(await visible(ben.page.getByText(/May ganyan nang pangalan/)), "duplicate nickname rejected");
  await fillProfile(ben, "Ben", "Palaka");
  await ben.page.getByRole("button", { name: /Join Room/ }).click();
  await ben.page.waitForURL(/\/room\?code=/);

  await host.page.getByText("Ben", { exact: false }).first().waitFor({ timeout: 10000 });
  check(await host.page.getByText("3 / 12").isVisible(), "host sees 3 players live");
  await shot(host, "lobby");
  check(!(await ana.page.getByRole("button", { name: /Start Game/ }).count()), "only the host has Start");

  // --- round 1: synced question, private answers, reveal, dispute
  await host.page.getByRole("button", { name: /Start Game/ }).click();
  const [q1h, q1a, q1b] = await Promise.all([prompt(host), prompt(ana), prompt(ben)]);
  check(q1h === q1a && q1a === q1b, `everyone got the same question: "${q1h}"`);
  await host.page.getByRole("button", { name: /Skip countdown/ }).click();
  await Promise.all([host, ana, ben].map((p) => p.page.getByLabel("Your answer").waitFor({ timeout: 10000 })));
  const [v1] = validFor(q1h, 1);
  await host.page.getByLabel("Your answer").fill(v1);
  await host.page.getByRole("button", { name: /Lock In Answer/ }).click();
  await ana.page.getByText("1 out of 3 players have answered").waitFor({ timeout: 10000 });
  check(!(await ana.page.getByText(v1, { exact: true }).count()), "Ana cannot see Josh's answer before reveal");
  await shot(ana, "answering");
  await ana.page.getByLabel("Your answer").fill(v1.toLowerCase());
  await ana.page.getByRole("button", { name: /Lock In Answer/ }).click();

  // Ben refreshes mid-round (reconnect), then answers something unknown
  await ben.page.reload();
  await ben.page.getByLabel("Your answer").waitFor({ timeout: 15000 });
  check(true, "Ben reloaded mid-round and is back in the game");
  await ben.page.getByLabel("Your answer").fill("Lola Nidas secret answer");
  await ben.page.getByRole("button", { name: /Lock In Answer/ }).click();

  await Promise.all([host, ana, ben].map((p) => p.page.getByText("Answer Reveal!").waitFor({ timeout: 10000 })));
  check(true, "all three see the reveal as soon as everyone locked in");
  await host.page.waitForTimeout(1800);
  await shot(host, "reveal");
  check((await host.page.getByText("Duplicate").count()) === 2, "Josh and Ana are duplicates");
  check((await host.page.getByText("Unverified").count()) === 1, "Ben's answer is unverified");

  await host.page.getByRole("button", { name: /Continue/ }).click();
  await ben.page.getByText("Botohan na!").waitFor();
  await ben.page.getByRole("button", { name: /Challenge my answer/ }).click();
  await ana.page.getByRole("button", { name: /Valid/ }).click({ timeout: 10000 });
  await host.page.getByRole("button", { name: /Valid/ }).click({ timeout: 10000 });
  await ben.page.getByText(/Barkada-approved! \(this game only\)/).waitFor({ timeout: 10000 });
  check(true, "dispute approved by the other two players");
  await shot(ben, "review");
  await host.page.getByRole("button", { name: /Done voting/ }).click();
  await ben.page.getByText("Scoreboard").first().waitFor();
  check(await ben.page.getByText("100 pts").first().isVisible(), "Ben scored 100 after approval");
  await shot(ben, "scoreboard");

  // --- round 2: Ben doesn't answer, timer runs out on the server clock
  await host.page.getByRole("button", { name: /Next round/ }).click();
  const q2 = await prompt(ana);
  await Promise.all([host, ana].map((p) => p.page.getByLabel("Your answer").waitFor({ timeout: 15000 })));
  const [a2, b2] = validFor(q2, 2);
  await host.page.getByLabel("Your answer").fill(a2);
  await host.page.getByRole("button", { name: /Lock In Answer/ }).click();
  await ana.page.getByLabel("Your answer").fill(b2);
  await ana.page.getByRole("button", { name: /Lock In Answer/ }).click();
  await ben.page.getByText("Answer Reveal!").waitFor({ timeout: 25000 });
  check((await ben.page.getByText("No answer").count()) === 1, "timer expired, Ben recorded as no answer");
  check((await ben.page.getByText("Unique!").count()) === 2, "two different valid answers are both unique");

  // --- round 3 then final results
  await host.page.getByRole("button", { name: /Continue/ }).click();
  await host.page.getByRole("button", { name: /Next round/ }).click();
  const q3 = await prompt(host);
  await Promise.all([host, ana, ben].map((p) => p.page.getByLabel("Your answer").waitFor({ timeout: 15000 })));
  const vs = validFor(q3, 3);
  for (const [i, p] of [host, ana, ben].entries()) {
    await p.page.getByLabel("Your answer").fill(vs[i]);
    await p.page.getByRole("button", { name: /Lock In Answer/ }).click();
  }
  await host.page.getByRole("button", { name: /Continue/ }).click({ timeout: 10000 });
  await host.page.getByRole("button", { name: /See final results/ }).click();
  await Promise.all([host, ana, ben].map((p) => p.page.getByText("Final Leaderboard").waitFor({ timeout: 10000 })));
  check(true, "everyone reached the final results");
  await host.page.waitForTimeout(1500);
  await shot(host, "final");

  // --- rematch without rejoining
  await host.page.getByRole("button", { name: /Play Again/ }).click();
  const [r1, r2] = await Promise.all([prompt(ana), prompt(ben)]);
  check(r1 === r2 && ![q1h, q2, q3].includes(r1), "rematch started for everyone with a new question");

  // --- host disconnects: host role moves to Ana
  await host.ctx.close();
  await ana.page.getByRole("button", { name: /Skip countdown|Continue|Next round/ }).first().waitFor({ timeout: 70000 });
  check(true, "Ana became host after Josh disconnected");

  // --- outsider cannot open the room
  const eve = await player("Eve");
  await eve.page.goto(`${BASE}/room?code=${code}`);
  await eve.page.waitForURL(/\/join\?code=/, { timeout: 15000 });
  check(true, "outsider is sent to the join page (and late join is blocked)");
  await fillProfile(eve, "Eve");
  await eve.page.getByRole("button", { name: /Join Room/ }).click();
  check(await visible(eve.page.getByText(/already started/)), "late joiner blocked mid-game");
} catch (e) {
  failures++;
  console.error("✗ e2e crashed:", e.message);
} finally {
  if (errors.length) console.log("page errors:\n" + errors.join("\n"));
  await browser.close();
}
console.log(failures ? `${failures} check(s) failed` : "all e2e checks passed");
process.exit(failures ? 1 : 0);
