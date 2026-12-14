import Link from "next/link";
import { Card, Screen } from "@/components/ui";
import report from "@/generated/dataset-sources.json";

export const metadata = { title: "Sources & credits · Bawal Sikat!" };

export default function About() {
  return (
    <Screen>
      <Link href="/" className="font-bold text-white underline">‹ Home</Link>
      <Card>
        <h1 className="font-display text-3xl font-extrabold">Sources &amp; credits</h1>
        <p className="mt-2 font-semibold">
          Every answer in Bawal Sikat! comes from a reliable, reusable source. The game currently has{" "}
          <b>{report.questions}</b> questions and <b>{report.answers.toLocaleString()}</b> verified answers.
          Answers the barkada approves during a game only count for that game and are saved for review, never added
          automatically.
        </p>
        <h2 className="mt-4 font-display text-xl font-extrabold">Data sources</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {report.sources.map((s) => (
            <li key={s.url}>
              <a className="text-royal underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>{" "}
              <span className="text-navy/60">({s.license})</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-navy/60">
          Text from Wikipedia is used under CC BY-SA 4.0. Country data © mledoze/countries contributors, ODbL 1.0.
          Brand and product names belong to their owners and are used only as trivia answers.
        </p>
      </Card>
    </Screen>
  );
}
