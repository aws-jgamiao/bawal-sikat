"use client";

import Link from "next/link";
import { Suspense, use, useEffect, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import {
  AvatarPicker,
  FinalResults,
  Leaderboard,
  NicknameInput,
  QuestionCard,
  RevealList,
  RoundShout,
  SettingsForm,
} from "@/components/game";
import { Avatar, Button, Card, Screen, TimerRing } from "@/components/ui";
import { AVATARS } from "@/lib/avatars";
import { totals } from "@/lib/game/awards";
import { DEFAULT_SETTINGS, MAX_PLAYERS } from "@/lib/game/settings";
import type { OfflinePack } from "@/lib/game/types";
import { normalizeAnswer } from "@/lib/game/normalize";
import { sfx } from "@/lib/sound";
import * as G from "@/lib/local/localGame";

function useOfflinePack() {
  const [pack, setPack] = useState<OfflinePack | null>(null);
  useEffect(() => {
    // Loaded only for Play Local, so online players never download the answer list.
    import("@/generated/offline-pack.json").then((m) => setPack(m.default as unknown as OfflinePack));
  }, []);
  return pack;
}

function loadSaved(): G.LocalState {
  try {
    const raw = localStorage.getItem(G.STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as G.LocalState) : null;
    return parsed?.version === 1 ? parsed : G.newLocalState(DEFAULT_SETTINGS);
  } catch {
    return G.newLocalState(DEFAULT_SETTINGS);
  }
}

function usePersistentState() {
  use(browser("The local game is saved in localStorage."));
  const [state, setState] = useState<G.LocalState | null>(loadSaved);
  useEffect(() => {
    if (state) localStorage.setItem(G.STORAGE_KEY, JSON.stringify(state));
  }, [state]);
  return [state, setState] as const;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function LocalGameInner() {
  const pack = useOfflinePack();
  const [s, setS] = usePersistentState();
  if (!s || !pack) {
    return (
      <Screen>
        <p className="mt-20 text-center font-display text-2xl font-bold text-white">Sandali lang...</p>
      </Screen>
    );
  }
  const update = (f: (x: G.LocalState) => G.LocalState) => setS((prev) => (prev ? f(prev) : prev));
  return <LocalScreens s={s} pack={pack} update={update} />;
}

const Loading = () => (
  <Screen>
    <p className="mt-20 text-center font-display text-2xl font-bold text-white">Sandali lang...</p>
  </Screen>
);

export default function LocalGame() {
  return (
    <Suspense fallback={<Loading />}>
      <LocalGameInner />
    </Suspense>
  );
}

function LocalScreens({
  s,
  pack,
  update,
}: {
  s: G.LocalState;
  pack: OfflinePack;
  update: (f: (x: G.LocalState) => G.LocalState) => void;
}) {
  const q = pack.questions.find((x) => x.id === s.questionIds[s.round]);
  const players = s.players;
  const runningTotals = useMemo(() => {
    const t = totals(players.map((p) => p.id), s.results);
    return Object.fromEntries(t.map((x) => [x.playerId, x.total]));
  }, [players, s.results]);

  switch (s.phase) {
    case "setup":
      return <Setup s={s} pack={pack} update={update} />;
    case "question":
      return (
        <Screen>
          <TopBar s={s} />
          {q && <QuestionCard prompt={q.prompt} category={q.category} round={s.round} rounds={s.questionIds.length} />}
          <p className="text-center font-bold text-white">Read it out loud, then pass the phone around. Bawal sumilip!</p>
          <Button tone="yellow" onClick={() => update(G.beginTurns)}>Start answering</Button>
        </Screen>
      );
    case "pass": {
      const p = players[s.turn];
      return (
        <Screen>
          <TopBar s={s} />
          <Card className="animate-pop flex flex-col items-center gap-3 text-center">
            <p className="font-display text-xl font-bold text-navy/60">Pass the phone to</p>
            <Avatar id={p.avatar} size={96} ring="ring-4 ring-sun" />
            <p className="font-display text-4xl font-extrabold">{p.name}</p>
            <p className="font-semibold text-navy/60">
              {s.turn} of {players.length} answered
            </p>
          </Card>
          <Button tone="green" onClick={() => update((x) => G.startTurn(x))}>Ako na! I&apos;m {p.name}</Button>
        </Screen>
      );
    }
    case "answer":
      return <AnswerTurn s={s} pack={pack} update={update} />;
    case "reveal":
    case "review":
      return <RevealReview s={s} pack={pack} update={update} />;
    case "scoreboard":
      return (
        <Screen>
          <TopBar s={s} />
          <Card>
            <h2 className="mb-3 font-display text-2xl font-extrabold">Scoreboard</h2>
            <Leaderboard players={players} totalsById={runningTotals} />
          </Card>
          <Button tone="blue" onClick={() => update(G.nextRound)}>
            {s.round + 1 >= s.questionIds.length ? "See final results 🏆" : "Next round ›"}
          </Button>
        </Screen>
      );
    case "gameover":
      return (
        <Screen>
          <FinalResults
            players={players}
            rounds={s.results}
            actions={
              <>
                <Button tone="yellow" onClick={() => update((x) => G.rematch(x, pack))}>🔁 Rematch, same players</Button>
                <Button tone="cream" onClick={() => update((x) => ({ ...x, phase: "setup" }))}>⚙️ Change players or settings</Button>
                <Link href="/" className="text-center font-bold text-white underline">Return home</Link>
              </>
            }
          />
        </Screen>
      );
  }
}

function TopBar({ s }: { s: G.LocalState }) {
  return (
    <div className="flex items-center justify-between text-white">
      <Link href="/" className="font-bold underline" onClick={(e) => { if (!confirm("Leave this game? Progress is saved on this device.")) e.preventDefault(); }}>‹ Home</Link>
      <div className="flex gap-1" aria-label={`Round ${s.round + 1} of ${s.questionIds.length}`}>
        {s.questionIds.map((_, i) => (
          <span key={i} className={`h-2 w-5 rounded-full ${i < s.round ? "bg-sun" : i === s.round ? "bg-white" : "bg-white/25"}`} />
        ))}
      </div>
      <span className="font-bold">👥 {s.players.length}</span>
    </div>
  );
}

function Setup({ s, pack, update }: { s: G.LocalState; pack: OfflinePack; update: (f: (x: G.LocalState) => G.LocalState) => void }) {
  const taken = s.players.map((p) => p.avatar);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(() => AVATARS.find((a) => !taken.includes(a.id))?.id ?? AVATARS[0].id);
  const nameTaken = s.players.some((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  const add = () => {
    const n = name.trim();
    if (!n || nameTaken || s.players.length >= MAX_PLAYERS) return;
    update((x) => ({ ...x, players: [...x.players, { id: crypto.randomUUID(), name: n, avatar }] }));
    setName("");
    const nextFree = AVATARS.find((a) => a.id !== avatar && !taken.includes(a.id));
    if (nextFree) setAvatar(nextFree.id);
  };
  return (
    <Screen>
      <Link href="/" className="font-bold text-white underline">‹ Home</Link>
      <h1 className="text-stroke text-center font-display text-4xl font-extrabold text-sun">Play Local</h1>
      <p className="-mt-2 text-center font-semibold text-white">One phone, pass-and-play. No internet needed.</p>
      <Card>
        <h2 className="font-display text-xl font-extrabold">Players ({s.players.length}/{MAX_PLAYERS})</h2>
        <ul className="my-2 flex flex-col gap-1.5">
          {s.players.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white px-2 py-1.5">
              <Avatar id={p.avatar} size={34} />
              <span className="flex-1 font-display text-lg font-bold">{p.name}</span>
              <button
                aria-label={`Remove ${p.name}`}
                className="rounded-lg px-2 font-bold text-pinoy-red"
                onClick={() => update((x) => ({ ...x, players: x.players.filter((y) => y.id !== p.id) }))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <NicknameInput value={name} onChange={setName} />
          {nameTaken && <p className="text-sm font-bold text-pinoy-red">May ganyan nang pangalan. Pick another nickname.</p>}
          <AvatarPicker value={avatar} onChange={setAvatar} taken={taken} />
          <Button tone="blue" size="md" type="submit" disabled={!name.trim() || nameTaken || s.players.length >= MAX_PLAYERS}>
            + Add player
          </Button>
        </form>
      </Card>
      <Card>
        <h2 className="mb-2 font-display text-xl font-extrabold">Game settings</h2>
        <SettingsForm value={s.settings} onChange={(v) => update((x) => ({ ...x, settings: v }))} />
      </Card>
      <Button tone="green" disabled={s.players.length < 2} onClick={() => update((x) => G.startGame(x, pack))}>
        ▶ Start game
      </Button>
      {s.players.length < 2 && <p className="text-center font-bold text-white/80">Add at least 2 players.</p>}
    </Screen>
  );
}

function AnswerTurn({ s, pack, update }: { s: G.LocalState; pack: OfflinePack; update: (f: (x: G.LocalState) => G.LocalState) => void }) {
  const q = pack.questions.find((x) => x.id === s.questionIds[s.round])!;
  const p = s.players[s.turn];
  const [text, setText] = useState("");
  const now = useNow(true);
  const remaining = ((s.turnEndsAt ?? now) - now) / 1000;
  const locked = useRef(false);
  const lock = () => {
    if (locked.current) return;
    locked.current = true;
    sfx("lock");
    update((x) => G.lockAnswer(x, pack, text));
  };
  const lastTick = useRef(0);
  useEffect(() => {
    if (remaining <= 0) lock();
    const sec = Math.ceil(remaining);
    if (sec <= 5 && sec > 0 && sec !== lastTick.current) {
      lastTick.current = sec;
      sfx("tick");
    }
  });
  return (
    <Screen>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-white">
          <Avatar id={p.avatar} size={40} />
          <span className="font-display text-xl font-extrabold">{p.name}</span>
        </div>
        <TimerRing remaining={remaining} total={s.settings.answerSeconds} size={80} />
      </div>
      <QuestionCard prompt={q.prompt} category={q.category} round={s.round} rounds={s.questionIds.length} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          lock();
        }}
        className="flex flex-col gap-3"
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 80))}
          placeholder="Type your answer..."
          autoComplete="off"
          autoCapitalize="words"
          className="w-full rounded-2xl border-4 border-white/20 bg-white px-4 py-4 font-display text-2xl font-bold text-navy outline-none focus:border-sun"
        />
        <Button tone="yellow" type="submit">🔒 Lock In Answer</Button>
      </form>
    </Screen>
  );
}

function RevealReview({ s, pack, update }: { s: G.LocalState; pack: OfflinePack; update: (f: (x: G.LocalState) => G.LocalState) => void }) {
  const q = pack.questions.find((x) => x.id === s.questionIds[s.round])!;
  const rows = (s.current ?? []).map((r) => ({
    ...r,
    disputeStatus: s.disputes.find((d) => d.playerId === r.playerId)?.status ?? null,
  }));
  useEffect(() => {
    if (s.phase === "reveal") sfx("reveal");
  }, [s.phase]);
  // one block per distinct unverified/approved answer text
  const seenText = new Set<string>();
  const unverified = rows.filter((r) => {
    if (!(r.verdict === "unverified" || r.communityApproved)) return false;
    const k = normalizeAnswer(r.text);
    if (seenText.has(k)) return false;
    seenText.add(k);
    return true;
  });
  const others = q.answerIds.filter((id) => !rows.some((r) => r.answerId === id));
  const sample = [...others].sort((a, b) => hash(a + s.round) - hash(b + s.round)).slice(0, 6).map((id) => pack.answers[id]?.name);
  return (
    <Screen>
      <TopBar s={s} />
      <h1 className="text-stroke text-center font-display text-4xl font-extrabold text-sun">
        {s.phase === "review" ? "Botohan na!" : "Answer Reveal!"}
      </h1>
      <Card>
        <p className="mb-3 font-display text-lg font-bold text-navy/70">{q.prompt}</p>
        <RevealList rows={rows} players={s.players} staggerMs={s.phase === "reveal" ? 450 : 0} />
        {sample.length > 0 && (
          <p className="mt-3 text-sm font-semibold text-navy/70">
            💡 Iba pang valid answers: {sample.join(", ")}…
          </p>
        )}
      </Card>
      {s.phase === "reveal" && <RoundShout rows={rows} />}
      {s.phase === "review" && (
        <Card>
          <h2 className="font-display text-xl font-extrabold">Hindi namin kilala ang sagot na ito</h2>
          <p className="mb-2 text-sm font-semibold text-navy/70">
            The answer&apos;s owner can challenge. Everyone else votes. Majority of the other players must approve; ties are rejected.
          </p>
          {unverified.map((r) => {
            const owners = G.ownersOf(s, r.playerId);
            const owner = s.players.find((p) => p.id === r.playerId)!;
            const d = s.disputes.find((x) => owners.includes(x.playerId));
            return (
              <div key={r.playerId} className="mb-3 rounded-2xl bg-white p-3">
                <div className="flex items-center gap-2">
                  <Avatar id={owner.avatar} size={32} />
                  <span className="font-bold">{owners.map((id) => s.players.find((p) => p.id === id)?.name).join(" & ")}:</span>
                  <span className="font-display text-lg font-extrabold">&ldquo;{r.text}&rdquo;</span>
                </div>
                {!d && (
                  <Button tone="blue" size="md" className="mt-2" onClick={() => update((x) => G.challenge(x, r.playerId))}>
                    ✋ {owner.name}: Challenge!
                  </Button>
                )}
                {d && d.status === "voting" && (
                  <div className="mt-2 grid grid-cols-1 gap-1.5">
                    {s.players.filter((p) => !owners.includes(p.id)).map((v) => {
                      const voted = d.approve.includes(v.id) ? "yes" : d.reject.includes(v.id) ? "no" : null;
                      return (
                        <div key={v.id} className="flex items-center gap-2">
                          <Avatar id={v.avatar} size={28} />
                          <span className="flex-1 truncate font-bold">{v.name}</span>
                          <button className={`rounded-lg px-3 py-1 font-bold ${voted === "yes" ? "bg-go text-white" : "bg-gray-100"}`} onClick={() => update((x) => G.vote(x, pack, d.playerId, v.id, true))}>👍</button>
                          <button className={`rounded-lg px-3 py-1 font-bold ${voted === "no" ? "bg-pinoy-red text-white" : "bg-gray-100"}`} onClick={() => update((x) => G.vote(x, pack, d.playerId, v.id, false))}>👎</button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {d && d.status !== "voting" && (
                  <p className={`mt-2 font-display text-lg font-extrabold ${d.status === "approved" ? "text-green-700" : "text-pinoy-red"}`}>
                    {d.status === "approved" ? "✅ Barkada-approved! (this game only)" : "❌ Rejected"}
                  </p>
                )}
              </div>
            );
          })}
        </Card>
      )}
      {s.phase === "reveal" ? (
        <Button tone="blue" onClick={() => update(G.openReview)}>Continue ›</Button>
      ) : (
        <Button tone="blue" onClick={() => update((x) => G.finishReview(x, pack))}>Done voting ›</Button>
      )}
    </Screen>
  );
}

/** Stable pseudo-random order so the "other answers" list doesn't reshuffle on re-render. */
function hash(x: string): number {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619);
  return h >>> 0;
}
