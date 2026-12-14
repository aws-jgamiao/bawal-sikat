/**
 * World countries and capitals from the `world-countries` dataset
 * (mledoze/countries, ODbL 1.0). Run: npx tsx scripts/sources/world.ts
 * Scope: 193 UN member states plus the two UN observer states.
 */
import { readFileSync } from "node:fs";
import { firstLetter, writeSet, type Item, type SetQuestion } from "./common";

interface Country {
  name: { common: string; official: string };
  cca2: string;
  cca3: string;
  unMember: boolean;
  capital: string[];
  region: string;
  subregion: string;
  landlocked: boolean;
  altSpellings: string[];
  translations?: Record<string, { common: string }>;
}

const all: Country[] = JSON.parse(
  readFileSync("node_modules/world-countries/countries.json", "utf8"),
);
const countries = all.filter((c) => c.unMember || ["VAT", "PSE"].includes(c.cca3));

const SOURCES = [
  {
    title: "world-countries (mledoze/countries)",
    url: "https://github.com/mledoze/countries",
    license: "ODbL 1.0",
  },
];

// Common English nicknames the dataset does not carry.
const EXTRA: Record<string, string[]> = {
  USA: ["America", "USA", "US", "United States of America", "Amerika", "Estados Unidos"],
  GBR: ["UK", "Britain", "Great Britain", "England"],
  KOR: ["Korea", "South Korea", "Korea South"],
  PRK: ["North Korea"],
  CHN: ["China", "Tsina"],
  JPN: ["Hapon"],
  PHL: ["Pilipinas"],
  NLD: ["Holland"],
  CZE: ["Czech Republic"],
  CIV: ["Ivory Coast", "Cote d'Ivoire"],
  MMR: ["Burma"],
  SWZ: ["Swaziland"],
  MKD: ["Macedonia"],
  TLS: ["East Timor", "Timor Leste"],
  COD: ["DR Congo", "DRC", "Congo-Kinshasa", "Democratic Republic of the Congo"],
  COG: ["Congo-Brazzaville", "Republic of the Congo"],
  ARE: ["UAE", "Dubai"],
  VAT: ["Vatican", "Holy See"],
  TUR: ["Turkey", "Turkiye"],
  CPV: ["Cape Verde"],
  RUS: ["Russia"],
};
// Short aliases from altSpellings that are too ambiguous (e.g. two-letter codes).
const okAlias = (s: string) => s.length >= 4 && /^[\p{L} .'’-]+$/u.test(s);

const SUBREGION_LABEL: Record<string, string> = {
  "South-Eastern Asia": "Southeast Asia",
  "Eastern Asia": "East Asia",
  "Southern Asia": "South Asia",
  "Western Asia": "the Middle East / Western Asia",
  "South America": "South America",
  Caribbean: "the Caribbean",
  "Eastern Africa": "East Africa",
  "Western Africa": "West Africa",
  "Northern Africa": "North Africa",
  "Middle Africa": "Central Africa",
  "Northern Europe": "Northern Europe",
  "Western Europe": "Western Europe",
};

const ASEAN = ["BRN", "KHM", "IDN", "LAO", "MYS", "MMR", "PHL", "SGP", "THA", "VNM", "TLS"];

const countryItems: Item[] = countries.map((c) => ({
  name: c.name.common,
  key: `country-${c.cca3.toLowerCase()}`,
  aliases: [
    c.name.official,
    ...c.altSpellings.filter(okAlias),
    ...(EXTRA[c.cca3] ?? []),
  ].filter((a) => a !== c.name.common),
  tags: [
    `region:${c.region}`,
    `subregion:${c.subregion}`,
    `letter:${firstLetter(c.name.common)}`,
    ...(c.landlocked ? ["landlocked"] : []),
    ...(ASEAN.includes(c.cca3) ? ["asean"] : []),
  ],
}));

const CAPITAL_EXTRA: Record<string, string[]> = {
  "Washington, D.C.": ["Washington", "Washington DC", "DC"],
  "Mexico City": ["Ciudad de Mexico", "CDMX"],
  "Kuala Lumpur": ["KL"],
  "Kyiv": ["Kiev"],
  "Beijing": ["Peking"],
  "New Delhi": ["Delhi"],
  "Yangon": ["Rangoon"],
  "City of Victoria": ["Victoria"],
  "Bern": ["Berne"],
};
const capitalItems: Item[] = countries.flatMap((c) =>
  c.capital.map((cap) => ({
    name: cap,
    key: `capital-${c.cca3.toLowerCase()}-${cap.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    aliases: CAPITAL_EXTRA[cap] ?? [],
    tags: [`region:${c.region}`, `subregion:${c.subregion}`],
  })),
);

const qCountries: SetQuestion[] = [
  { id: "world-country-any", prompt: "Name a country in the world." },
  { id: "world-country-landlocked", prompt: "Name a landlocked country (no coastline).", tags: ["landlocked"] },
  { id: "world-country-asean", prompt: "Name a member country of ASEAN.", tags: ["asean"] },
];
for (const region of ["Africa", "Asia", "Europe", "Americas", "Oceania"]) {
  qCountries.push({
    id: `world-country-${region.toLowerCase()}`,
    prompt:
      region === "Americas"
        ? "Name a country in North, Central or South America (including the Caribbean)."
        : `Name a country in ${region}.`,
    tags: [`region:${region}`],
  });
}
for (const [sub, label] of Object.entries(SUBREGION_LABEL)) {
  qCountries.push({
    id: `world-country-sub-${sub.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    prompt: `Name a country in ${label}.`,
    tags: [`subregion:${sub}`],
  });
}
for (const L of "ABCGMNPST") {
  qCountries.push({
    id: `world-country-letter-${L}`,
    prompt: `Name a country that starts with the letter ${L}.`,
    tags: [`letter:${L}`],
  });
}

const qCapitals: SetQuestion[] = [
  { id: "world-capital-any", prompt: "Name a capital city of any country." },
];
for (const region of ["Africa", "Asia", "Europe", "Americas"]) {
  qCapitals.push({
    id: `world-capital-${region.toLowerCase()}`,
    prompt:
      region === "Americas"
        ? "Name the capital city of a country in the Americas."
        : `Name the capital city of a country in ${region}.`,
    tags: [`region:${region}`],
  });
}

writeSet("data/sets/generated/world-countries.json", {
  id: "world-country",
  category: "world",
  sources: SOURCES,
  items: countryItems,
  questions: qCountries,
});
writeSet("data/sets/generated/world-capitals.json", {
  id: "world-capital",
  category: "world",
  sources: SOURCES,
  items: capitalItems,
  questions: qCapitals,
});
