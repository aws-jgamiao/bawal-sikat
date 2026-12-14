"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ProfileForm } from "@/components/online/ProfileForm";
import { Card, Screen } from "@/components/ui";
import { call, ensureGuest, friendly, saveProfile } from "@/lib/online/client";

function JoinForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [code, setCode] = useState(() => (params.get("code") ?? "").replace(/\D/g, "").slice(0, 6));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ProfileForm
      submitLabel="🎟️ Join Room"
      busy={busy}
      error={error}
      extraValid={code.length === 6}
      onSubmit={async (p) => {
        setBusy(true);
        setError(null);
        try {
          await ensureGuest();
          saveProfile(p);
          await call("bs_join_room", { p_code: code, p_nickname: p.nickname, p_avatar: p.avatar });
          router.push(`/room?code=${code}`);
        } catch (e) {
          setError(friendly(e));
          setBusy(false);
        }
      }}
    >
      <Card>
        <label htmlFor="code" className="mb-1 block text-sm font-extrabold uppercase tracking-wide text-navy/60">
          Room code
        </label>
        <input
          id="code"
          inputMode="numeric"
          autoComplete="off"
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="w-full rounded-2xl border-4 border-navy/10 bg-white px-4 py-3 text-center font-display text-4xl font-extrabold tracking-[0.3em] text-royal outline-none focus:border-royal"
        />
      </Card>
    </ProfileForm>
  );
}

export default function JoinRoom() {
  return (
    <Screen>
      <Link href="/" className="font-bold text-white underline">‹ Home</Link>
      <h1 className="text-stroke text-center font-display text-4xl font-extrabold text-sun">Join a Room</h1>
      <p className="-mt-2 text-center font-semibold text-white">Ask the host for the 6-digit code.</p>
      <Suspense fallback={null}>
        <JoinForm />
      </Suspense>
    </Screen>
  );
}
