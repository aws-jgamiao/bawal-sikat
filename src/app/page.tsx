import Link from "next/link";
import { Logo, Screen, Tagline } from "@/components/ui";

const btn =
  "btn-3d flex w-full items-center justify-between gap-2 rounded-2xl px-5 py-4 font-display text-2xl font-extrabold";

export default function Home() {
  return (
    <Screen>
      <div className="pt-6 text-center">
        <Logo />
        <Tagline />
      </div>
      <nav className="mt-6 flex flex-col gap-4">
        <Link href="/create" className={`${btn} bg-royal text-white ring-4 ring-white/30`}>
          <span>👥 Create a Room</span>
          <span aria-hidden>›</span>
        </Link>
        <Link href="/join" className={`${btn} bg-sun text-navy`}>
          <span>🎟️ Join a Room</span>
          <span aria-hidden>›</span>
        </Link>
        <Link href="/local" className={`${btn} bg-cream text-navy`}>
          <span>🎮 Play Local</span>
          <span aria-hidden>›</span>
        </Link>
      </nav>
      <section className="mt-4 rounded-3xl bg-white/10 p-4 text-white">
        <h2 className="font-display text-xl font-extrabold text-sun">Paano laruin?</h2>
        <ol className="mt-1 list-decimal space-y-1 pl-5 font-semibold">
          <li>Everyone gets the same question, like &ldquo;Name a supermarket in the Philippines.&rdquo;</li>
          <li>Type a correct answer before time runs out. Walang kopyahan!</li>
          <li>Only answers nobody else gave score 100 points. Bawal sikat!</li>
        </ol>
      </section>
      <div className="flex justify-center gap-4 pt-2 text-sm font-bold text-white/70">
        <Link href="/about" className="underline">Sources &amp; credits</Link>
      </div>
      <div className="pointer-events-none mt-2 flex justify-center gap-4 text-6xl">
        <span className="animate-float">🐃</span>
        <span className="animate-float [animation-delay:400ms]">🦅</span>
        <span className="animate-float [animation-delay:800ms]">🐸</span>
      </div>
    </Screen>
  );
}
