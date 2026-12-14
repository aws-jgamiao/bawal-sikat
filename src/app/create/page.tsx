"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsForm } from "@/components/game";
import { ProfileForm } from "@/components/online/ProfileForm";
import { Card, Screen } from "@/components/ui";
import { DEFAULT_SETTINGS, type GameSettings } from "@/lib/game/settings";
import { call, ensureGuest, friendly, saveProfile } from "@/lib/online/client";

export default function CreateRoom() {
  const router = useRouter();
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen>
      <Link href="/" className="font-bold text-white underline">‹ Home</Link>
      <h1 className="text-stroke text-center font-display text-4xl font-extrabold text-sun">Create a Room</h1>
      <p className="-mt-2 text-center font-semibold text-white">Private room for you and your barkada.</p>
      <ProfileForm
        submitLabel="🎉 Create Room"
        busy={busy}
        error={error}
        onSubmit={async (p) => {
          setBusy(true);
          setError(null);
          try {
            await ensureGuest();
            saveProfile(p);
            const r = await call<{ code: string }>("bs_create_room", {
              p_nickname: p.nickname,
              p_avatar: p.avatar,
              p_settings: settings,
            });
            router.push(`/room?code=${r.code}`);
          } catch (e) {
            setError(friendly(e));
            setBusy(false);
          }
        }}
        after={
          <Card>
            <h2 className="mb-2 font-display text-xl font-extrabold">Game settings</h2>
            <SettingsForm value={settings} onChange={setSettings} showMaxPlayers />
            <p className="mt-2 text-sm font-semibold text-navy/60">You can still change these in the lobby.</p>
          </Card>
        }
      />
    </Screen>
  );
}
