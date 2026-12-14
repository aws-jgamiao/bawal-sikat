"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { FinalResults, Leaderboard, QuestionCard, RevealList, RoundShout, SettingsForm, categoryOf, type PlayerLite } from "@/components/game";
import { Avatar, Button, Card, Pill, TimerRing } from "@/components/ui";
import type { RoundResultLite } from "@/lib/game/awards";
import type { GameSettings } from "@/lib/game/settings";
import { call, friendly, inviteLink } from "@/lib/online/client";
import { useClock, useRoom, type RoomState } from "@/lib/online/useRoom";
import { sfx, soundEnabled, setSoundEnabled } from "@/lib/sound";

type Ctx = {
  s: RoomState;
  roomId: string;
  isHost: boolean;
  me: string;
  players: PlayerLite[];
  serverNow: () => number;
  act: (fn: string, args?: Record<string, unknown>) => Promise<boolean>;
};

export function RoomScreens({ roomId }: { roomId: string }) {
  const { state: s, status, refresh, serverNow, live } = useRoom(roomId);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  // play a little sound when someone joins the lobby
  const count = s?.players.length ?? 0;
  const prevCount = useRef(count);
  useEffect(() => {
    if (s?.room.phase === "LOBBY" && count > prevCount.current) sfx("join");
    prevCount.current = count;
  }, [count, s?.room.phase]);

  if (status === "gone") {
    return (
      <Card className="mt-10 text-center">
        <p className="text-5xl">👋</p>
        <p className="my-3 font-display text-xl font-bold">You are no longer in this room.</p>
        <p className="mb-3 font-semibold text-navy/60">The host may have removed you, or the room expired.</p>
        <Link href="/"><Button tone="blue">Return home</Button></Link>
      </Card>
    );
  }
  if (!s) {
    return (
      <p className="mt-20 text-center font-display text-2xl font-bold text-white">
        {status === "error" ? "Connection problem. Retrying..." : "Sandali lang..."}
      </p>
    );
  }

  const ctx: Ctx = {
    s,
    roomId,
    isHost: s.room.host_player_id === s.me.player_id,
    me: s.me.player_id,
    players: s.players.map((p) => ({ id: p.id, name: p.nickname, avatar: p.avatar })),
    serverNow,
    act: async (fn, args = {}) => {
      try {
        await call(fn, { p_room: roomId, ...args });
        void refresh();
        return true;
      } catch (e) {
        setToast(friendly(e));
        void refresh();
        return false;
      }
    },
  };

  return (
    <>
      <TopBar ctx={ctx} live={live} />
      <Phase ctx={ctx} />
      {toast && (
        <div role="alert" className="animate-pop fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl bg-pinoy-red px-4 py-3 text-center font-bold text-white shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}

function Phase({ ctx }: { ctx: Ctx }) {
  switch (ctx.s.room.phase) {
    case "LOBBY":
      return <Lobby ctx={ctx} />;
    case "QUESTION":
    case "NEXT_ROUND":
      return <GetReady ctx={ctx} />;
    case "ANSWERING":
      return <Answering ctx={ctx} key={ctx.s.round?.id} />;
    case "REVEAL":
    case "REVIEW":
      return <Reveal ctx={ctx} />;
    case "SCOREBOARD":
      return <Scoreboard ctx={ctx} />;
    case "GAME_OVER":
      return <GameOver ctx={ctx} />;
  }
}

function TopBar({ ctx, live }: { ctx: Ctx; live: boolean }) {
  const router = useRouter();
  const { s } = ctx;
  const [sound, setSound] = useState(soundEnabled);
  const leave = async () => {
    if (!confirm(s.room.phase === "LOBBY" ? "Leave this room?" : "Leave the game? You can rejoin with the same code while it lasts.")) return;
    await ctx.act("bs_leave");
    router.push("/");
  };
  return (
    <div className="flex items-center justify-between gap-2 text-white">
      <button onClick={leave} className="font-bold underline">‹ Leave</button>
      {s.round && s.room.phase !== "LOBBY" && s.room.phase !== "GAME_OVER" ? (
        <div className="flex gap-1" aria-label={`Round ${s.round.no} of ${s.round.total}`}>
          {Array.from({ length: s.round.total }, (_, i) => (
            <span key={i} className={`h-2 w-4 rounded-full ${i < s.round!.no - 1 ? "bg-sun" : i === s.round!.no - 1 ? "bg-white" : "bg-white/25"}`} />
          ))}
        </div>
      ) : (
        <span className="font-display font-extrabold tracking-widest">#{s.room.code}</span>
      )}
      <div className="flex items-center gap-2">
        <span title={live ? "Live" : "Reconnecting"} className={`h-2.5 w-2.5 rounded-full ${live ? "bg-go" : "animate-pulse bg-sun"}`} />
        <button
          aria-label={sound ? "Turn sound off" : "Turn sound on"}
          onClick={() => {
            setSoundEnabled(!sound);
            setSound(!sound);
          }}
          className="text-xl"
        >
          {sound ? "🔊" : "🔇"}
        </button>
      </div>
    </div>
  );
}

function PlayerChips({ ctx, mark }: { ctx: Ctx; mark?: (id: string) => React.ReactNode }) {
  const { s } = ctx;
  return (
    <ul className="flex flex-wrap justify-center gap-3">
      {s.players.filter((p) => !p.left).map((p) => (
        <li key={p.id} className="flex w-16 flex-col items-center text-center text-white">
          <span className={`relative ${p.connected ? "" : "opacity-40"}`}>
            <Avatar id={p.avatar} size={52} ring={p.id === ctx.me ? "ring-4 ring-sun" : undefined} />
            {mark?.(p.id)}
          </span>
          <span className="mt-1 w-full truncate text-xs font-bold">{p.nickname}</span>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- lobby
function Lobby({ ctx }: { ctx: Ctx }) {
  const { s, isHost } = ctx;
  const [copied, setCopied] = useState<"" | "code" | "link">("");
  // local edits win while a save is pending, then the server copy takes over again
  const [pending, setPending] = useState<GameSettings | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draft = pending ?? s.room.settings;
  const active = s.players.filter((p) => !p.left);
  const copy = async (what: "code" | "link") => {
    const text = what === "code" ? s.room.code : inviteLink(s.room.code);
    try {
      if (what === "link" && navigator.share) {
        await navigator.share({ title: "Bawal Sikat!", text: `Join my Bawal Sikat room: ${s.room.code}`, url: text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(what);
        setTimeout(() => setCopied(""), 2000);
      }
    } catch {
      /* user closed the share sheet */
    }
  };
  const cats = s.room.settings.categories;
  return (
    <>
      <Card className="text-center">
        <p className="font-display text-lg font-bold text-navy/60">Room code</p>
        <button
          onClick={() => copy("code")}
          className="font-display text-6xl font-extrabold tracking-[0.15em] text-royal"
          aria-label={`Room code ${s.room.code.split("").join(" ")}. Tap to copy.`}
        >
          {s.room.code}
        </button>
        <p className="text-sm font-bold text-navy/60">{copied === "code" ? "Copied! ✅" : "Tap the code to copy"}</p>
        <Button tone="yellow" size="md" className="mt-3" onClick={() => copy("link")}>
          {copied === "link" ? "Invite link copied! ✅" : "🔗 Share invite link"}
        </Button>
        <p className="mt-2 text-sm font-semibold text-navy/70">Share your room code with your barkada!</p>
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-xl font-extrabold">Players</h2>
          <Pill tone="blue">{active.length} / {s.room.settings.maxPlayers}</Pill>
        </div>
        <ul className="flex flex-col gap-1.5">
          {active.map((p) => (
            <li key={p.id} className="animate-slide-up flex items-center gap-2 rounded-xl bg-white px-2 py-1.5">
              <Avatar id={p.avatar} size={36} />
              <span className="flex-1 truncate font-display text-lg font-bold">
                {p.nickname} {p.id === ctx.me && <span className="text-sm text-navy/50">(you)</span>}
              </span>
              {p.id === s.room.host_player_id && <span title="Host">👑</span>}
              <span title={p.connected ? "Online" : "Offline"} className={`h-2.5 w-2.5 rounded-full ${p.connected ? "bg-go" : "bg-gray-300"}`} />
              {isHost && p.id !== ctx.me && (
                <button
                  aria-label={`Remove ${p.nickname}`}
                  className="rounded-lg px-2 font-bold text-pinoy-red"
                  onClick={() => confirm(`Remove ${p.nickname} from the room?`) && ctx.act("bs_kick", { p_player: p.id })}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {active.length < 2 && <p className="mt-2 text-center font-semibold text-navy/60">Waiting for at least one more player...</p>}
      </Card>

      <Card>
        <h2 className="mb-2 font-display text-xl font-extrabold">Settings</h2>
        {isHost ? (
          <SettingsForm
            value={draft}
            showMaxPlayers
            onChange={(v) => {
              setPending(v);
              if (saveTimer.current) clearTimeout(saveTimer.current);
              saveTimer.current = setTimeout(async () => {
                await ctx.act("bs_update_settings", { p_settings: v });
                setPending(null);
              }, 400);
            }}
          />
        ) : (
          <ul className="space-y-1 font-semibold">
            <li>🔁 {s.room.settings.rounds} rounds · ⏱️ {s.room.settings.answerSeconds}s per answer</li>
            <li>🎯 Difficulty: {s.room.settings.difficulty}</li>
            <li className="flex flex-wrap gap-1 pt-1">
              {cats.map((c) => (
                <Pill key={c} tone="yellow">{categoryOf(c)?.emoji} {categoryOf(c)?.label}</Pill>
              ))}
            </li>
          </ul>
        )}
      </Card>

      {isHost ? (
        <Button tone="green" disabled={active.length < 2} onClick={() => ctx.act("bs_start_game")}>▶ Start Game</Button>
      ) : (
        <p className="animate-pulse text-center font-display text-xl font-bold text-white">Hinihintay ang host na mag-start...</p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- question intro
function GetReady({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  useClock(true);
  if (!s.round) return null;
  const left = s.room.phase_ends_at ? Math.ceil((new Date(s.room.phase_ends_at).getTime() - ctx.serverNow()) / 1000) : 0;
  return (
    <>
      <QuestionCard prompt={s.round.question.prompt} category={s.round.question.category} round={s.round.no - 1} rounds={s.round.total} />
      <div className="text-center">
        <p className="font-display text-xl font-bold text-white">Get ready...</p>
        <p key={left} className="animate-pop font-display text-7xl font-extrabold text-sun">{Math.max(1, left)}</p>
      </div>
      {ctx.isHost && <Button tone="ghost" size="md" onClick={() => ctx.act("bs_advance")}>Skip countdown ›</Button>}
    </>
  );
}

// ---------------------------------------------------------------- answering
function Answering({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const submitted = s.my_submission;
  const total = s.room.settings.answerSeconds;
  const deadline = s.round?.deadline_at ? new Date(s.round.deadline_at).getTime() : 0;
  useClock(!submitted);
  const remaining = (deadline - ctx.serverNow()) / 1000;
  const sentRef = useRef(false);
  const lock = async () => {
    if (sentRef.current) return;
    sentRef.current = true;
    setSending(true);
    sfx("lock");
    const ok = await ctx.act("bs_submit_answer", { p_text: text });
    if (!ok) sentRef.current = false;
    setSending(false);
  };
  // time is up: lock whatever was typed (the server allows a short grace period)
  useEffect(() => {
    if (!submitted && remaining <= 0 && text.trim() && !sentRef.current) void lock();
  });
  const lastTick = useRef(0);
  useEffect(() => {
    const sec = Math.ceil(remaining);
    if (!submitted && sec <= 5 && sec > 0 && sec !== lastTick.current) {
      lastTick.current = sec;
      sfx("tick");
    }
  });
  if (!s.round) return null;
  const eligible = Math.max(s.round.eligible_count, s.round.submitted_count);
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="font-display text-lg font-bold text-white">
          {s.round.submitted_count} out of {eligible} players have answered
        </div>
        <TimerRing remaining={remaining} total={total} size={80} />
      </div>
      <QuestionCard prompt={s.round.question.prompt} category={s.round.question.category} round={s.round.no - 1} rounds={s.round.total} />
      {submitted ? (
        <Card className="animate-pop text-center">
          <p className="text-4xl">🔒</p>
          <p className="font-display text-xl font-bold text-navy/60">Locked in:</p>
          <p className="font-display text-3xl font-extrabold">{submitted.text || "—"}</p>
          <p className="mt-2 font-semibold text-navy/60">Abangan ang reveal! Waiting for the others...</p>
        </Card>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void lock();
          }}
        >
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 80))}
            placeholder="Type your answer..."
            autoComplete="off"
            autoCapitalize="words"
            aria-label="Your answer"
            disabled={sending || remaining < -1.5}
            className="w-full rounded-2xl border-4 border-white/20 bg-white px-4 py-4 font-display text-2xl font-bold text-navy outline-none focus:border-sun"
          />
          <Button tone="yellow" type="submit" disabled={sending || remaining < -1.5 || !text.trim()}>
            🔒 Lock In Answer
          </Button>
          <p className="text-center text-sm font-semibold text-white/70">Only answers nobody else gives score. Bawal sikat!</p>
        </form>
      )}
      <PlayerChips ctx={ctx} mark={(id) => (s.players.find((p) => p.id === id)?.submitted ? <span className="absolute -bottom-1 -right-1 rounded-full bg-go px-1 text-xs">✓</span> : null)} />
    </>
  );
}

// ---------------------------------------------------------------- reveal + review
function Reveal({ ctx }: { ctx: Ctx }) {
  const { s, isHost } = ctx;
  const review = s.room.phase === "REVIEW";
  useClock(true, 1000);
  // stagger the flip animation only on the first paint of the reveal
  const [stagger, setStagger] = useState(!review);
  useEffect(() => {
    if (!review) sfx("reveal");
  }, [review]);
  useEffect(() => {
    const id = setTimeout(() => setStagger(false), 5000);
    return () => clearTimeout(id);
  }, []);
  if (!s.round || !s.results) return null;
  const rows = s.results.map((r) => ({
    playerId: r.player_id,
    text: r.text,
    verdict: r.verdict,
    points: r.points,
    communityApproved: r.community_approved,
  }));
  const mine = s.results.find((r) => r.player_id === ctx.me);
  const myDispute = mine && s.disputes?.find((d) => d.owners.includes(ctx.me));
  const left = s.room.phase_ends_at ? Math.max(0, Math.ceil((new Date(s.room.phase_ends_at).getTime() - ctx.serverNow()) / 1000)) : 0;
  const unverifiedTexts = new Map<string, string>();
  for (const r of s.results) if (r.verdict === "unverified") unverifiedTexts.set(r.text.toLowerCase(), r.text);
  return (
    <>
      <h1 className="text-stroke text-center font-display text-4xl font-extrabold text-sun">{review ? "Botohan na!" : "Answer Reveal!"}</h1>
      <Card>
        <p className="mb-3 font-display text-lg font-bold text-navy/70">{s.round.question.prompt}</p>
        <RevealList rows={rows} players={ctx.players} staggerMs={stagger ? 450 : 0} />
        {s.other_answers && s.other_answers.length > 0 && (
          <p className="mt-3 text-sm font-semibold text-navy/70">💡 Iba pang valid answers: {s.other_answers.join(", ")}…</p>
        )}
      </Card>
      {!review && <RoundShout rows={rows} />}
      {review && (
        <Card>
          <h2 className="font-display text-xl font-extrabold">Hindi namin kilala ang sagot na ito</h2>
          <p className="mb-2 text-sm font-semibold text-navy/70">
            If your answer is right but we didn&apos;t recognise it, challenge it. Everyone else votes. A majority of the other
            players must approve; ties are rejected. Approvals count for this game only.
          </p>
          {mine?.verdict === "unverified" && !myDispute && (
            <Button tone="blue" size="md" className="mb-3" onClick={() => ctx.act("bs_challenge")}>
              ✋ Challenge my answer &ldquo;{mine.text}&rdquo;
            </Button>
          )}
          {(s.disputes ?? []).map((d) => {
            const owner = d.owners.includes(ctx.me);
            const names = d.owners.map((id) => s.players.find((p) => p.id === id)?.nickname).join(" & ");
            return (
              <div key={d.id} className="mb-2 rounded-2xl bg-white p-3">
                <p className="font-bold">
                  {names}: <span className="font-display text-lg font-extrabold">&ldquo;{d.text}&rdquo;</span>
                </p>
                <p className="text-sm font-semibold text-navy/60">
                  👍 {d.approve} · 👎 {d.reject} · needs {Math.floor(d.eligible / 2) + 1} of {d.eligible} to pass
                </p>
                {d.status === "voting" && !owner && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button tone={d.my_vote === true ? "green" : "cream"} size="md" onClick={() => ctx.act("bs_vote", { p_dispute: d.id, p_approve: true })}>👍 Valid</Button>
                    <Button tone={d.my_vote === false ? "red" : "cream"} size="md" onClick={() => ctx.act("bs_vote", { p_dispute: d.id, p_approve: false })}>👎 Hindi</Button>
                  </div>
                )}
                {d.status === "voting" && owner && <p className="mt-1 text-sm font-bold text-royal">Waiting for the barkada to vote...</p>}
                {d.status !== "voting" && (
                  <p className={`mt-1 font-display text-lg font-extrabold ${d.status === "approved" ? "text-green-700" : "text-pinoy-red"}`}>
                    {d.status === "approved" ? "✅ Barkada-approved! (this game only)" : "❌ Rejected"}
                  </p>
                )}
              </div>
            );
          })}
          {(s.disputes ?? []).length === 0 && unverifiedTexts.size > 0 && (
            <p className="text-sm font-semibold text-navy/60">No challenges yet.</p>
          )}
        </Card>
      )}
      {isHost ? (
        <Button tone="blue" onClick={() => ctx.act("bs_advance")}>
          {review ? "Done voting ›" : "Continue ›"} <span className="text-sm opacity-70">({left}s)</span>
        </Button>
      ) : (
        <p className="text-center font-bold text-white/80">The host will continue, or it moves on in {left}s.</p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- scoreboard
function Scoreboard({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  useClock(true, 1000);
  const totals = Object.fromEntries(s.players.map((p) => [p.id, p.score]));
  const last = s.round && s.round.no >= s.round.total;
  const left = s.room.phase_ends_at ? Math.max(0, Math.ceil((new Date(s.room.phase_ends_at).getTime() - ctx.serverNow()) / 1000)) : 0;
  return (
    <>
      <h1 className="text-stroke text-center font-display text-4xl font-extrabold text-sun">Scoreboard</h1>
      <Card>
        <Leaderboard players={ctx.players} totalsById={totals} />
      </Card>
      {ctx.isHost ? (
        <Button tone="blue" onClick={() => ctx.act("bs_advance")}>
          {last ? "See final results 🏆" : "Next round ›"} <span className="text-sm opacity-70">({left}s)</span>
        </Button>
      ) : (
        <p className="text-center font-bold text-white/80">Next up in {left}s...</p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- final
function GameOver({ ctx }: { ctx: Ctx }) {
  const { s, isHost } = ctx;
  const router = useRouter();
  const rounds = useMemo(() => {
    const by = new Map<number, RoundResultLite[]>();
    for (const h of s.history ?? []) {
      by.set(h.round, [...(by.get(h.round) ?? []), { playerId: h.player_id, answerId: h.answer_key, verdict: h.verdict, points: h.points }]);
    }
    return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  }, [s.history]);
  useEffect(() => sfx("win"), []);
  const players = ctx.players.filter((p) => !s.players.find((x) => x.id === p.id)?.left || rounds.some((r) => r.some((x) => x.playerId === p.id)));
  return (
    <FinalResults
      players={players}
      rounds={rounds}
      actions={
        <>
          {isHost ? (
            <>
              <Button tone="yellow" onClick={() => ctx.act("bs_rematch", { p_start_now: true })}>🔁 Play Again: same players, new questions</Button>
              <Button tone="cream" onClick={() => ctx.act("bs_rematch", { p_start_now: false })}>⚙️ Change Settings</Button>
            </>
          ) : (
            <p className="text-center font-display text-lg font-bold text-white">Waiting for the host to start a rematch...</p>
          )}
          <button
            className="text-center font-bold text-white underline"
            onClick={async () => {
              await ctx.act("bs_leave");
              router.push("/");
            }}
          >
            Return home
          </button>
        </>
      }
    />
  );
}
