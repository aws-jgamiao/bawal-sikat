import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";

/**
 * Integration tests run against a real Supabase (local stack by default):
 *   npx supabase start
 *   SUPABASE_TEST_URL=http://127.0.0.1:54321 SUPABASE_TEST_KEY=<publishable> \
 *   SUPABASE_TEST_DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:integration
 * Without these variables the tests are skipped.
 */
export const URL = process.env.SUPABASE_TEST_URL ?? "";
export const KEY = process.env.SUPABASE_TEST_KEY ?? "";
export const DB = process.env.SUPABASE_TEST_DB ?? "";
export const enabled = Boolean(URL && KEY && DB);

/** Run SQL as the database owner (test setup only: time travel, lookups). */
export function sql(query: string): string {
  return execFileSync("psql", [DB, "-At", "-v", "ON_ERROR_STOP=1", "-c", query], {
    encoding: "utf8",
  }).trim();
}

export function lit(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export interface Guest {
  client: SupabaseClient;
  userId: string;
}

/** A fresh anonymous player, like a separate browser. */
export async function guest(): Promise<Guest> {
  const client = createClient(URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return { client, userId: data.user!.id };
}

export async function rpc<T = unknown>(g: Guest, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await g.client.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function rpcError(g: Guest, fn: string, args: Record<string, unknown> = {}): Promise<string> {
  const { error } = await g.client.rpc(fn, args);
  return error?.message ?? "";
}
