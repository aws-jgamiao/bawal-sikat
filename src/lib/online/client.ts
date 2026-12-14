"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client. Only the PUBLISHABLE key is ever used here; every
 * game action goes through bs_* database functions that check who is calling.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://twtuuuxtuwjlcszpiznh.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_Co3REg5WzAGCeOn-eUUlqw_UrKZ7dq2";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "bawal-sikat:auth" },
      realtime: { params: { eventsPerSecond: 10 } },
    });
  }
  return client;
}

/** Signs in as an anonymous guest once; the session is kept in localStorage. */
export async function ensureGuest(): Promise<string> {
  const sb = supabase();
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session.user.id;
  const res = await sb.auth.signInAnonymously();
  if (res.error) throw new Error(res.error.message.includes("Anonymous") ? "ANON_DISABLED" : res.error.message);
  return res.data.user!.id;
}

export class GameError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export async function call<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) {
    const code = /^[A-Z_]+$/.test(error.message) ? error.message : "NETWORK";
    if (code === "NETWORK") console.warn(fn, error);
    throw new GameError(code);
  }
  return data as T;
}

const MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: "Walang ganyang room. Check the 6-digit code.",
  ROOM_EXPIRED: "That room has expired. Ask the host to make a new one.",
  ROOM_FULL: "Puno na! The room is full.",
  NICKNAME_TAKEN: "May ganyan nang pangalan sa room. Pick another nickname.",
  GAME_IN_PROGRESS: "The game already started. Wait for the next one!",
  KICKED: "The host removed you from this room.",
  NOT_IN_ROOM: "You are not in this room.",
  BAD_NICKNAME: "Nickname must be 1 to 16 characters.",
  NEED_TWO_PLAYERS: "Kailangan ng at least 2 players.",
  HOST_ONLY: "Only the host can do that.",
  TOO_LATE: "Time's up! Your answer didn't make it.",
  ALREADY_LOCKED: "You already locked in an answer.",
  TOO_MANY_ROOMS: "You made a lot of rooms recently. Try again in a few minutes.",
  ANON_DISABLED: "Online play isn't switched on yet (guest sign-in is disabled in Supabase).",
  NETWORK: "Connection problem. Check your internet and try again.",
};

export function friendly(e: unknown): string {
  const code = e instanceof GameError ? e.code : e instanceof Error ? e.message : "NETWORK";
  return MESSAGES[code] ?? MESSAGES.NETWORK;
}

const PROFILE_KEY = "bawal-sikat:profile";
export interface Profile {
  nickname: string;
  avatar: string;
}
export function loadProfile(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null");
  } catch {
    return null;
  }
}
export function saveProfile(p: Profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
}

export function inviteLink(code: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${base}/join?code=${code}`;
}
