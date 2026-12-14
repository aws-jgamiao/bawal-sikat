"use client";

import { Suspense, use, useState, type ReactNode } from "react";
import { browser } from "react-dom";
import { AvatarPicker, NicknameInput } from "@/components/game";
import { Button, Card } from "@/components/ui";
import { AVATARS } from "@/lib/avatars";
import { loadProfile, type Profile } from "@/lib/online/client";

/** Nickname + avatar card used by Create and Join. Remembers the last choice. */
type Props = {
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (p: Profile) => void;
  children?: ReactNode;
  after?: ReactNode;
  extraValid?: boolean;
};

export function ProfileForm(props: Props) {
  return (
    <Suspense fallback={<p className="text-center font-bold text-white">Sandali lang...</p>}>
      <ProfileFormInner {...props} />
    </Suspense>
  );
}

function ProfileFormInner({
  submitLabel,
  busy,
  error,
  onSubmit,
  children,
  after,
  extraValid = true,
}: Props) {
  use(browser("The last nickname and avatar are remembered in localStorage."));
  const [nickname, setNickname] = useState(() => loadProfile()?.nickname ?? "");
  const [avatar, setAvatar] = useState(() => {
    const saved = loadProfile()?.avatar;
    return saved && AVATARS.some((a) => a.id === saved) ? saved : AVATARS[0].id;
  });
  const valid = nickname.trim().length > 0 && extraValid;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) onSubmit({ nickname: nickname.trim(), avatar });
      }}
    >
      {children}
      <Card>
        <label className="mb-1 block text-sm font-extrabold uppercase tracking-wide text-navy/60" htmlFor="nick">
          Your nickname
        </label>
        <div id="nick">
          <NicknameInput value={nickname} onChange={setNickname} />
        </div>
        <div className="mb-1 mt-3 text-sm font-extrabold uppercase tracking-wide text-navy/60">Pick your avatar</div>
        <AvatarPicker value={avatar} onChange={setAvatar} />
      </Card>
      {after}
      {error && (
        <p role="alert" className="rounded-2xl bg-pinoy-red px-4 py-2 text-center font-bold text-white">
          {error}
        </p>
      )}
      <Button tone="green" type="submit" disabled={!valid || busy}>
        {busy ? "Sandali lang..." : submitLabel}
      </Button>
    </form>
  );
}
