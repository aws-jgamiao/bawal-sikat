/**
 * Shopping malls, from the raw Wikipedia extracts in data/raw/.
 * Run: npx tsx scripts/sources/malls.ts
 */
import { readFileSync } from "node:fs";
import { normalizeAnswer } from "../../src/lib/game/normalize";
import { slug, writeSet, type SetQuestion } from "./common";

const MM_CITIES = new Set([
  "Caloocan", "Las Piñas", "Makati", "Malabon", "Mandaluyong", "Manila", "Marikina",
  "Muntinlupa", "Navotas", "Parañaque", "Pasay", "Pasig", "Quezon City", "San Juan",
  "Taguig", "Valenzuela", "Pateros",
]);

function rows(file: string): string[][] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => l.split("|").map((x) => x.trim()));
}

const ALIASES: Record<string, string[]> = {
  "SM Mall of Asia": ["MOA", "Mall of Asia", "SM MOA"],
  "SM North EDSA": ["SM North", "SM City North EDSA", "North EDSA"],
  "SM Megamall": ["Megamall", "Mega Mall"],
  "SM Araneta City": ["SM Cubao", "SM Araneta"],
  "SM City Santa Mesa": ["SM Sta Mesa", "SM Santa Mesa", "SM Centerpoint"],
  "SM Southmall": ["Southmall", "SM South Mall"],
  "SM Seaside City": ["SM Seaside", "SM Seaside Cebu"],
  "SM Lanang": ["SM Lanang Premier"],
  "SM J Mall": ["J Mall", "SM Jmall"],
  "Robinsons Galleria": ["Galleria", "Robinsons Galleria Ortigas"],
  "Gateway Mall": ["Gateway", "Gateway Mall Araneta"],
  "Greenhills Shopping Center": ["Greenhills", "Greenhills Mall", "Greenhills Shopping Center"],
  "Market! Market!": ["Market Market"],
  "UP Town Center": ["UPTC", "U.P. Town Center", "UP Town"],
  "Bonifacio High Street": ["BHS", "High Street"],
  TriNoma: ["Trinoma Mall"],
  "Festival Alabang": ["Festival Mall", "Festival Supermall"],
  "Alabang Town Center": ["ATC"],
  "Power Plant Mall": ["Rockwell", "Powerplant Mall", "Power Plant"],
  "Shangri-La Plaza": ["Shang", "Shangri-La Mall", "Shangri-La Plaza Mall"],
  "Eastwood Mall": ["Eastwood"],
  Glorietta: ["Glorietta Mall"],
  Greenbelt: ["Greenbelt Mall"],
  "Tutuban Center": ["Tutuban"],
  "168 Shopping Mall": ["168", "168 Mall"],
  "Ali Mall": ["Ali Mall Cubao"],
  "Ayala Malls Manila Bay": ["Ayala Manila Bay"],
  "Ayala Malls The 30th": ["The 30th", "Ayala 30th"],
  "Ayala Malls Vertis North": ["Vertis North", "Ayala Vertis"],
  "Ayala Malls Circuit": ["Circuit Makati", "Ayala Circuit"],
  "Ayala Malls Feliz": ["Ayala Feliz"],
  "Ayala Malls Cloverleaf": ["Ayala Cloverleaf"],
  "Ayala Malls South Park": ["Ayala South Park"],
  "Ayala Malls Arca South": ["Ayala Arca South"],
  "Ayala Malls Marikina": ["Ayala Marikina"],
  "Ayala Malls One Ayala": ["One Ayala"],
  "Venice Grand Canal": ["Venice Grand Canal Mall", "Venice Mall"],
  "Lucky Chinatown": ["Lucky Chinatown Mall"],
  "Robinsons Magnolia": ["Magnolia"],
  "Eton Centris": ["Centris", "Centris Walk"],
};

const opTag = (op: string, name: string): string[] => {
  const s = `${op} ${name}`.toLowerCase();
  const t: string[] = [];
  if (/^sm |^s maison|^the podium/.test(name.toLowerCase()) || s.includes("sm prime")) t.push("op:sm");
  if (s.includes("ayala")) t.push("op:ayala");
  if (s.includes("robinsons land") || name.startsWith("Robinsons")) t.push("op:robinsons");
  if (s.includes("megaworld")) t.push("op:megaworld");
  if (s.includes("vista land")) t.push("op:vista");
  return t;
};

const fix = (n: string) => n.replace(/\bSta\.\s*/g, "Santa ");
const items = new Map<string, { name: string; aliases: string[]; tags: Set<string> }>();
function add(name: string, city: string, op: string, metroList: boolean) {
  name = fix(name);
  const k = normalizeAnswer(name);
  const e = items.get(k) ?? { name, aliases: ALIASES[name] ?? [], tags: new Set<string>() };
  opTag(op, name).forEach((t) => e.tags.add(t));
  if (metroList || MM_CITIES.has(city)) e.tags.add("metro");
  else e.tags.add("provincial");
  e.tags.add(`city:${slug(city)}`);
  // "SM City X" is commonly called "SM X"
  const m = name.match(/^SM City (.+)$/);
  if (m) e.aliases = [...new Set([...e.aliases, `SM ${m[1]}`])];
  items.set(k, e);
}
for (const [name, city, op] of rows("data/raw/mm-malls.txt")) add(name, city, op ?? "", true);
for (const [name, city] of rows("data/raw/sm-malls.txt")) add(name, city, "SM Prime Holdings", false);

const all = [...items.values()].map((e) => ({ name: e.name, aliases: e.aliases, tags: [...e.tags] }));
const questions: SetQuestion[] = [
  { id: "mall-metro-any", prompt: "Name a shopping mall in Metro Manila.", tags: ["metro"], difficulty: "easy" },
  { id: "mall-sm-any", prompt: "Name an SM mall (any branch in the Philippines).", tags: ["op:sm"], difficulty: "easy" },
  { id: "mall-sm-provincial", prompt: "Name an SM mall outside Metro Manila.", tags: ["op:sm", "provincial"] },
  { id: "mall-ayala", prompt: "Name an Ayala mall in Metro Manila.", tags: ["op:ayala"] },
  { id: "mall-robinsons", prompt: "Name a Robinsons mall in Metro Manila.", tags: ["op:robinsons"] },
  { id: "mall-megaworld", prompt: "Name a Megaworld mall or lifestyle center.", tags: ["op:megaworld"] },
];
const cityCounts = new Map<string, number>();
for (const i of all) for (const t of i.tags) if (t.startsWith("city:")) cityCounts.set(t, (cityCounts.get(t) ?? 0) + 1);
const CITY_LABEL: Record<string, string> = {
  "city:quezon-city": "Quezon City", "city:makati": "Makati", "city:pasig": "Pasig",
  "city:taguig": "Taguig (including BGC)", "city:manila": "the City of Manila", "city:pasay": "Pasay",
  "city:mandaluyong": "Mandaluyong", "city:las-pinas": "Las Piñas", "city:paranaque": "Parañaque",
  "city:muntinlupa": "Muntinlupa", "city:caloocan": "Caloocan",
};
for (const [tag, label] of Object.entries(CITY_LABEL)) {
  if ((cityCounts.get(tag) ?? 0) >= 8)
    questions.push({ id: `mall-${tag.slice(5)}`, prompt: `Name a mall in ${label}.`, tags: [tag] });
}

writeSet("data/sets/generated/ph-malls.json", {
  id: "ph-mall",
  category: "malls",
  sources: [
    { title: "List of shopping malls in Metro Manila (Wikipedia)", url: "https://en.wikipedia.org/wiki/List_of_shopping_malls_in_Metro_Manila", license: "CC BY-SA 4.0" },
    { title: "SM Supermalls (Wikipedia)", url: "https://en.wikipedia.org/wiki/SM_Supermalls", license: "CC BY-SA 4.0" },
  ],
  items: all,
  questions,
});
