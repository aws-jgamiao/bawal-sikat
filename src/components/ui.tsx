"use client";

import { avatarById } from "@/lib/avatars";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Tone = "blue" | "yellow" | "red" | "green" | "cream" | "ghost";
const TONES: Record<Tone, string> = {
  blue: "bg-royal text-white",
  yellow: "bg-sun text-navy",
  red: "bg-pinoy-red text-white",
  green: "bg-go text-white",
  cream: "bg-cream text-navy",
  ghost: "bg-white/10 text-white ring-2 ring-white/40",
};

export function Button({
  tone = "blue",
  size = "lg",
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: "md" | "lg" }) {
  return (
    <button
      {...rest}
      className={`btn-3d inline-flex w-full items-center justify-center gap-2 rounded-2xl font-display font-extrabold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed ${
        size === "lg" ? "px-5 py-3.5 text-xl" : "px-4 py-2.5 text-base"
      } ${TONES[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-3xl bg-cream p-5 text-navy shadow-[0_8px_0_rgba(0,0,0,0.18)] ${className}`}>{children}</div>
  );
}

export function Avatar({ id, size = 44, ring }: { id: string; size?: number; ring?: string }) {
  const a = avatarById(id);
  return (
    <span
      aria-label={a.label}
      role="img"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${ring ?? "ring-2 ring-white"}`}
      style={{ width: size, height: size, background: a.bg, fontSize: size * 0.58 }}
    >
      {a.emoji}
    </span>
  );
}

export function Logo({ size = "lg" }: { size?: "sm" | "lg" }) {
  const big = size === "lg";
  return (
    <div className="relative select-none text-center leading-[0.85]">
      <Sun className={`mx-auto ${big ? "-mb-6 h-20 w-20" : "-mb-3 h-10 w-10"}`} />
      <div
        className={`text-stroke font-display font-extrabold text-white drop-shadow-[0_4px_0_#17213a] ${
          big ? "text-6xl" : "text-3xl"
        }`}
      >
        BAWAL
      </div>
      <div
        className={`text-stroke -rotate-3 font-display font-extrabold text-sun drop-shadow-[0_4px_0_#17213a] ${
          big ? "text-7xl" : "text-4xl"
        }`}
      >
        SIKAT!
      </div>
    </div>
  );
}

export function Tagline() {
  return (
    <p className="mx-auto mt-3 w-fit -rotate-2 rounded-xl bg-cream px-4 py-1.5 font-display text-lg font-bold text-navy shadow-[0_4px_0_rgba(0,0,0,0.2)]">
      May tamang sagot, pero dapat kakaiba.
    </p>
  );
}

export function Sun({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g fill="#ffc83d">
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M50 2 L55 20 L45 20 Z" transform={`rotate(${i * 45} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="22" />
      </g>
    </svg>
  );
}

/** Triangle bunting along the top edge. */
export function Banderitas() {
  const colors = ["#ef4444", "#ffc83d", "#2454d3", "#22c55e", "#fff8e7"];
  return (
    <svg viewBox="0 0 400 28" preserveAspectRatio="none" className="h-7 w-full" aria-hidden>
      <path d="M0 3 Q200 12 400 3" stroke="#17213a" strokeWidth="1.5" fill="none" />
      {Array.from({ length: 16 }, (_, i) => {
        const x = i * 25 + 2;
        const y = Math.round((3 + Math.sin((i / 15) * Math.PI) * 5) * 100) / 100;
        return <path key={i} d={`M${x} ${y} L${x + 21} ${y} L${x + 10.5} ${y + 18} Z`} fill={colors[i % colors.length]} />;
      })}
    </svg>
  );
}

/** Animated countdown ring. `remaining` and `total` in seconds. */
export function TimerRing({ remaining, total, size = 92 }: { remaining: number; total: number; size?: number }) {
  const r = 40;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, remaining / total));
  const urgent = remaining <= 5;
  return (
    <div className={`relative ${urgent ? "animate-wiggle" : ""}`} style={{ width: size, height: size }} key={urgent ? Math.ceil(remaining) : "calm"}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="#17213a" stroke="#ffffff22" strokeWidth="10" />
        <circle
          cx="50" cy="50" r={r} fill="none"
          stroke={urgent ? "#ef4444" : frac < 0.5 ? "#ffc83d" : "#22c55e"}
          strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          style={{ transition: "stroke-dashoffset 0.25s linear" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-3xl font-extrabold text-white">
        {Math.max(0, Math.ceil(remaining))}
      </span>
    </div>
  );
}

export function Pill({ children, tone = "blue" }: { children: ReactNode; tone?: "blue" | "yellow" | "green" | "gray" | "red" | "purple" }) {
  const t = {
    blue: "bg-royal text-white",
    yellow: "bg-sun text-navy",
    green: "bg-go text-white",
    gray: "bg-gray-300 text-navy",
    red: "bg-pinoy-red text-white",
    purple: "bg-violet-500 text-white",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-extrabold ${t}`}>{children}</span>;
}

export function Screen({ children, light = false }: { children: ReactNode; light?: boolean }) {
  return (
    <main className={`${light ? "bg-fiesta-light" : "bg-fiesta"} relative min-h-dvh overflow-x-hidden`}>
      <Banderitas />
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-10 pt-2">{children}</div>
    </main>
  );
}
