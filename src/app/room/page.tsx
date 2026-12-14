"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { RoomScreens } from "@/components/online/RoomScreens";
import { Button, Card, Screen } from "@/components/ui";
import { call, ensureGuest, friendly, GameError, loadProfile, supabase } from "@/lib/online/client";

/**
 * /room?code=123456. Works after a refresh or when the tab was closed: the
 * anonymous session in localStorage still owns the same player row, so we
 * simply rejoin and carry on with the same answers and score.
 */
function RoomEntry() {
  const params = useSearchParams();
  const router = useRouter();
  const code = (params.get("code") ?? "").replace(/\D/g, "").slice(0, 6);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureGuest();
        // Only rooms I belong to are visible to me (row level security).
        const { data } = await supabase().from("rooms").select("id").eq("code", code).maybeSingle();
        if (!data) {
          router.replace(`/join?code=${code}`);
          return;
        }
        const p = loadProfile() ?? { nickname: "Player", avatar: "kalabaw" };
        const r = await call<{ room_id: string }>("bs_join_room", { p_code: code, p_nickname: p.nickname, p_avatar: p.avatar });
        if (!cancelled) setRoomId(r.room_id);
      } catch (e) {
        if (!cancelled) setError(friendly(e instanceof GameError ? e : new GameError("NETWORK")));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, router]);

  if (error) {
    return (
      <Card className="mt-10 text-center">
        <p className="text-5xl">😵</p>
        <p className="my-3 font-display text-xl font-bold">{error}</p>
        <Link href="/"><Button tone="blue">Return home</Button></Link>
      </Card>
    );
  }
  if (!roomId) return <p className="mt-20 text-center font-display text-2xl font-bold text-white">Papasok na...</p>;
  return <RoomScreens roomId={roomId} />;
}

export default function RoomPage() {
  return (
    <Screen>
      <Suspense fallback={null}>
        <RoomEntry />
      </Suspense>
    </Screen>
  );
}
