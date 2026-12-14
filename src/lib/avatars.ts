export interface AvatarDef {
  id: string;
  emoji: string;
  label: string;
  bg: string; // tailwind-friendly hex
}

/** Original emoji-based avatars, each on a colored badge. */
export const AVATARS: AvatarDef[] = [
  { id: "kalabaw", emoji: "🐃", label: "Kalabaw", bg: "#9ca3af" },
  { id: "agila", emoji: "🦅", label: "Agila", bg: "#f59e0b" },
  { id: "tigre", emoji: "🐯", label: "Tigre", bg: "#fbbf24" },
  { id: "pusa", emoji: "🐱", label: "Pusa", bg: "#f9a8d4" },
  { id: "palaka", emoji: "🐸", label: "Palaka", bg: "#86efac" },
  { id: "oso", emoji: "🐻", label: "Oso", bg: "#fdba74" },
  { id: "aso", emoji: "🐶", label: "Aso", bg: "#bfdbfe" },
  { id: "kuwago", emoji: "🦉", label: "Kuwago", bg: "#c4b5fd" },
  { id: "unggoy", emoji: "🐵", label: "Unggoy", bg: "#d6b48c" },
  { id: "baboy", emoji: "🐷", label: "Baboy", bg: "#fbcfe8" },
  { id: "manok", emoji: "🐔", label: "Manok", bg: "#fecaca" },
  { id: "isda", emoji: "🐟", label: "Isda", bg: "#7dd3fc" },
  { id: "pagong", emoji: "🐢", label: "Pagong", bg: "#a7f3d0" },
  { id: "kuneho", emoji: "🐰", label: "Kuneho", bg: "#e9d5ff" },
  { id: "panda", emoji: "🐼", label: "Panda", bg: "#e5e7eb" },
  { id: "unicorn", emoji: "🦄", label: "Unicorn", bg: "#fde68a" },
  { id: "pating", emoji: "🦈", label: "Pating", bg: "#93c5fd" },
  { id: "kambing", emoji: "🐐", label: "Kambing", bg: "#d9f99d" },
  { id: "loro", emoji: "🦜", label: "Loro", bg: "#4ade80" },
  { id: "butiki", emoji: "🦎", label: "Butiki", bg: "#bef264" },
];

export const avatarById = (id: string): AvatarDef =>
  AVATARS.find((a) => a.id === id) ?? AVATARS[0];
