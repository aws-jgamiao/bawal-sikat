"use client";

import { useEffect, useMemo, useState } from "react";
import { AVATARS } from "@/lib/avatars";
import { awards, totals, winners, type RoundResultLite } from "@/lib/game/awards";
import { expression } from "@/lib/game/expressions";
import { ROUND_CHOICES, TIME_CHOICES, type GameSettings } from "@/lib/game/settings";
import { CATEGORIES, type CategoryId, type Verdict } from "@/lib/game/types";
import { Avatar, Button, Card, Pill } from "./ui";

export interface PlayerLite {
  id: string;
  name: string;
  avatar: string;
}

export function AvatarPicker({ value, onChange, taken = [] }: { value: string; onChange: (id: string) => void; taken?: string[] }) {
  return (
    <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Choose an avatar">
      {AVATARS.map((a) => {
        const selected = value === a.id;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={a.label}
            onClick={() => onChange(a.id)}
            className={`flex aspect-square items-center justify-center rounded-2xl transition ${
              selected ? "scale-110 ring-4 ring-sun" : taken.includes(a.id) ? "opacity-40" : "hover:scale-105"
            }`}
            style={{ background: a.bg }}
          >
            <span className="text-3xl">{a.emoji}</span>
          </button>
        );
      })}
    </div>
  );
}

export function NicknameInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value.slice(0, 16))}
      placeholder="Your nickname"
      autoFocus={autoFocus}
      maxLength={16}
      autoComplete="off"
      className="w-full rounded-2xl border-4 border-navy/10 bg-white px-4 py-3 font-display text-xl font-bold text-navy outline-none focus:border-royal"
    />
  );
}

function Seg<T extends string | number>({ label, options, current, on, fmt, disabled }: { label: string; options: T[]; current: T; on: (v: T) => void; fmt?: (v: T) => string; disabled?: boolean }) {
  return (
    <div>
      <div className="mb-1 text-sm font-extrabold uppercase tracking-wide text-navy/60">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            disabled={disabled}
            onClick={() => on(o)}
            className={`rounded-xl px-3 py-1.5 font-display text-lg font-bold ${current === o ? "bg-royal text-white" : "bg-white text-navy"} disabled:opacity-60`}
          >
            {fmt ? fmt(o) : String(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsForm({
  value,
  onChange,
  showMaxPlayers,
  disabled,
}: {
  value: GameSettings;
  onChange: (s: GameSettings) => void;
  showMaxPlayers?: boolean;
  disabled?: boolean;
}) {
  const set = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => onChange({ ...value, [k]: v });
  const toggleCat = (c: CategoryId) => {
    const has = value.categories.includes(c);
    const next = has ? value.categories.filter((x) => x !== c) : [...value.categories, c];
    if (next.length) set("categories", next);
  };
  return (
    <div className="flex flex-col gap-3">
      <Seg disabled={disabled} label="Rounds" options={ROUND_CHOICES} current={value.rounds} on={(v) => set("rounds", v)} />
      <Seg disabled={disabled} label="Answer time" options={TIME_CHOICES} current={value.answerSeconds} on={(v) => set("answerSeconds", v)} fmt={(v) => `${v}s`} />
      <Seg
        disabled={disabled}
        label="Difficulty"
        options={["mixed", "easy", "medium", "hard"] as GameSettings["difficulty"][]}
        current={value.difficulty}
        on={(v) => set("difficulty", v)}
        fmt={(v) => ({ mixed: "Halo-halo", easy: "Easy", medium: "Medium", hard: "Hard" })[v]}
      />
      {showMaxPlayers && (
        <Seg disabled={disabled} label="Max players" options={[4, 6, 8, 12, 16, 20]} current={value.maxPlayers} on={(v) => set("maxPlayers", v)} />
      )}
      <div>
        <div className="mb-1 flex items-center justify-between text-sm font-extrabold uppercase tracking-wide text-navy/60">
          <span>Categories</span>
          <button
            type="button"
            disabled={disabled}
            className="text-royal underline"
            onClick={() => set("categories", CATEGORIES.map((c) => c.id))}
          >
            All
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => {
            const on = value.categories.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                disabled={disabled}
                aria-pressed={on}
                onClick={() => toggleCat(c.id)}
                className={`rounded-xl px-2.5 py-1 text-sm font-extrabold ${on ? "bg-sun text-navy" : "bg-white text-navy/50 line-through"} disabled:opacity-60`}
              >
                {c.emoji} {c.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function categoryOf(id: string) {
  return CATEGORIES.find((c) => c.id === id);
}

export function QuestionCard({ prompt, category, round, rounds }: { prompt: string; category: string; round: number; rounds: number }) {
  const cat = categoryOf(category);
  return (
    <Card className="animate-pop relative overflow-hidden pt-4">
      <div className="mb-2 flex items-center justify-between">
        <Pill tone="yellow">
          {cat?.emoji} {cat?.label}
        </Pill>
        <span className="font-display text-sm font-bold text-navy/50">
          Round {round + 1} of {rounds}
        </span>
      </div>
      <h2 className="font-display text-3xl font-extrabold leading-tight text-navy">{prompt}</h2>
      <div className="pointer-events-none absolute -bottom-6 -right-4 text-7xl opacity-15">{cat?.emoji}</div>
    </Card>
  );
}

const VERDICT_STYLE: Record<Verdict, { pill: string; label: string; row: string }> = {
  unique: { pill: "green", label: "Unique!", row: "bg-green-100" },
  duplicate: { pill: "red", label: "Duplicate", row: "bg-red-50" },
  invalid: { pill: "gray", label: "Invalid", row: "bg-gray-100" },
  blank: { pill: "gray", label: "No answer", row: "bg-gray-100" },
  unverified: { pill: "purple", label: "Unverified", row: "bg-violet-50" },
};

export interface RevealRow {
  playerId: string;
  text: string;
  verdict: Verdict;
  points: number;
  communityApproved?: boolean;
  disputeStatus?: "voting" | "approved" | "rejected" | null;
}

export function RevealList({ rows, players, staggerMs = 450 }: { rows: RevealRow[]; players: PlayerLite[]; staggerMs?: number }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r, i) => {
        const p = byId.get(r.playerId);
        const st = VERDICT_STYLE[r.verdict];
        return (
          <li
            key={r.playerId}
            className={`animate-flip flex items-center gap-3 rounded-2xl px-3 py-2 ${st.row}`}
            style={{ animationDelay: `${i * staggerMs}ms` }}
          >
            <Avatar id={p?.avatar ?? "kalabaw"} size={40} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold text-navy/60">{p?.name ?? "?"}</div>
              <div className="truncate font-display text-xl font-bold text-navy">{r.text || "—"}</div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Pill tone={st.pill as "green"}>{r.communityApproved ? "Barkada-approved ✓" : st.label}</Pill>
              <span className="font-display text-lg font-extrabold text-navy">{r.points ? `+${r.points}` : "0"}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function RoundShout({ rows }: { rows: RevealRow[] }) {
  const uniques = rows.filter((r) => r.verdict === "unique").length;
  const v: Verdict = uniques === 0 ? (rows.every((r) => r.verdict === "blank") ? "blank" : "duplicate") : "unique";
  return (
    <p className="animate-pop mx-auto w-fit -rotate-2 rounded-2xl bg-sun px-4 py-2 font-display text-2xl font-extrabold text-navy shadow-[0_5px_0_rgba(0,0,0,0.25)]">
      {expression(v, rows.length + uniques)}
    </p>
  );
}

export function Leaderboard({ players, totalsById }: { players: PlayerLite[]; totalsById: Record<string, number> }) {
  const sorted = [...players].sort((a, b) => (totalsById[b.id] ?? 0) - (totalsById[a.id] ?? 0));
  const colors = ["bg-sun", "bg-gray-200", "bg-orange-300"];
  return (
    <ol className="flex flex-col gap-2">
      {sorted.map((p, i) => (
        <li key={p.id} className="animate-slide-up flex items-center gap-3 rounded-2xl bg-white px-3 py-2" style={{ animationDelay: `${i * 80}ms` }}>
          <span className={`flex h-8 w-8 items-center justify-center rounded-full font-display font-extrabold ${colors[i] ?? "bg-cream"}`}>{i + 1}</span>
          <Avatar id={p.avatar} size={36} />
          <span className="flex-1 truncate font-display text-lg font-bold">{p.name}</span>
          <span className="font-display text-lg font-extrabold">{totalsById[p.id] ?? 0} pts</span>
        </li>
      ))}
    </ol>
  );
}

export function useConfetti(trigger: boolean) {
  useEffect(() => {
    if (!trigger) return;
    let cancelled = false;
    import("canvas-confetti").then(({ default: confetti }) => {
      if (cancelled) return;
      const colors = ["#2454d3", "#ef4444", "#ffc83d", "#22c55e", "#fff8e7"];
      confetti({ particleCount: 140, spread: 90, origin: { y: 0.3 }, colors });
      setTimeout(() => !cancelled && confetti({ particleCount: 90, spread: 120, origin: { y: 0.2 }, colors }), 600);
    });
    return () => {
      cancelled = true;
    };
  }, [trigger]);
}

export function FinalResults({
  players,
  rounds,
  actions,
}: {
  players: PlayerLite[];
  rounds: RoundResultLite[][];
  actions: React.ReactNode;
}) {
  const ids = players.map((p) => p.id);
  const t = useMemo(() => totals(ids, rounds), [ids, rounds]);
  const win = winners(t);
  const aw = awards(ids, rounds);
  const byId = new Map(players.map((p) => [p.id, p]));
  useConfetti(true);
  const [showAwards, setShowAwards] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShowAwards(true), 900);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <div className="animate-float text-6xl">🏆</div>
        <h1 className="text-stroke font-display text-4xl font-extrabold text-sun">
          {win.length > 1 ? "Joint Champions!" : "Bawal Sikat Champion!"}
        </h1>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {win.map((id) => (
            <div key={id} className="animate-pop flex flex-col items-center">
              <Avatar id={byId.get(id)?.avatar ?? "kalabaw"} size={72} ring="ring-4 ring-sun" />
              <span className="mt-1 font-display text-xl font-extrabold text-white">{byId.get(id)?.name}</span>
            </div>
          ))}
        </div>
      </div>
      <Card>
        <h2 className="mb-2 font-display text-2xl font-extrabold">Final Leaderboard</h2>
        <div className="mb-1 grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-3 px-1 text-xs font-extrabold uppercase text-navy/50">
          <span>Player</span><span title="Unique valid answers">Uniq</span><span title="Duplicate answers">Dup</span><span title="Invalid answers">Inv</span><span>Pts</span>
        </div>
        <ol className="flex flex-col gap-1.5">
          {t.map((p, i) => {
            const pl = byId.get(p.playerId);
            return (
              <li key={p.playerId} className={`grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-x-3 rounded-xl px-2 py-1.5 ${win.includes(p.playerId) ? "bg-sun/60" : "bg-white"}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-5 font-display font-extrabold">{i + 1}</span>
                  <Avatar id={pl?.avatar ?? "kalabaw"} size={30} />
                  <span className="truncate font-bold">{pl?.name}</span>
                </span>
                <span className="text-center font-bold text-green-700">{p.unique}</span>
                <span className="text-center font-bold text-red-600">{p.duplicate}</span>
                <span className="text-center font-bold text-gray-500">{p.invalid + p.blank}</span>
                <span className="font-display font-extrabold">{p.total}</span>
              </li>
            );
          })}
        </ol>
      </Card>
      {showAwards && aw.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {aw.map((a, i) => (
            <div key={a.id} className="animate-pop rounded-2xl bg-sun p-3 text-center text-navy shadow-[0_5px_0_rgba(0,0,0,0.2)]" style={{ animationDelay: `${i * 150}ms` }}>
              <div className="text-3xl">{{ kakaiba: "🌟", mainstream: "👯", encyclopedia: "📚", braincell: "🧠" }[a.id]}</div>
              <div className="font-display text-lg font-extrabold leading-tight">{a.title}</div>
              <div className="text-xs font-bold text-navy/60">{a.blurb}</div>
              <div className="mt-1 font-display font-bold">{a.playerIds.map((id) => byId.get(id)?.name).join(" & ")}</div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3">{actions}</div>
    </div>
  );
}

export function Btn(props: React.ComponentProps<typeof Button>) {
  return <Button {...props} />;
}
