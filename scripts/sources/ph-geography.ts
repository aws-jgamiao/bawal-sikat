/**
 * Philippine geography from the Philippine Standard Geographic Code (PSGC),
 * published by the Philippine Statistics Authority, via the MIT-licensed
 * `psgc-areas` npm package. Run: npx tsx scripts/sources/ph-geography.ts
 */
import { readFileSync } from "node:fs";
import { firstLetter, slug, writeSet, type Item, type SetQuestion } from "./common";

const load = (f: string) =>
  JSON.parse(readFileSync(`node_modules/psgc-areas/data/${f}.json`, "utf8"));

interface Area {
  code: string;
  name: string;
  region?: string;
  province?: string;
  cityClass?: string;
}

const regions: Area[] = load("regions");
const provinces: Area[] = load("provinces").filter(
  (p: Area) => !/not a province|special geographic area/i.test(p.name),
);
const cities: Area[] = load("cities");
const municipalities: Area[] = load("municipalities");

const SOURCES = [
  {
    title: "Philippine Standard Geographic Code (PSGC), Philippine Statistics Authority",
    url: "https://psa.gov.ph/classification/psgc",
    license: "Philippine government open data",
  },
  {
    title: "psgc-areas npm package",
    url: "https://www.npmjs.com/package/psgc-areas",
    license: "MIT",
  },
];

const reg2 = (code: string) => code.slice(0, 2);
const ISLAND_GROUP: Record<string, string> = {
  "13": "luzon", "14": "luzon", "01": "luzon", "02": "luzon", "03": "luzon",
  "04": "luzon", "17": "luzon", "05": "luzon",
  "06": "visayas", "07": "visayas", "08": "visayas", "18": "visayas",
  "09": "mindanao", "10": "mindanao", "11": "mindanao", "12": "mindanao",
  "16": "mindanao", "19": "mindanao",
};

// Short, friendly region names for prompts, plus aliases players use.
const REGION_INFO: Record<string, { short: string; aliases: string[] }> = {
  "13": { short: "Metro Manila (NCR)", aliases: ["NCR", "Metro Manila", "National Capital Region"] },
  "14": { short: "the Cordillera (CAR)", aliases: ["CAR", "Cordillera", "Cordillera Administrative Region"] },
  "01": { short: "the Ilocos Region", aliases: ["Region 1", "Region I", "Ilocos Region", "Ilocos"] },
  "02": { short: "Cagayan Valley", aliases: ["Region 2", "Region II", "Cagayan Valley"] },
  "03": { short: "Central Luzon", aliases: ["Region 3", "Region III", "Central Luzon"] },
  "04": { short: "CALABARZON", aliases: ["Region 4A", "Region IV-A", "CALABARZON"] },
  "17": { short: "MIMAROPA", aliases: ["Region 4B", "Region IV-B", "MIMAROPA", "Southwestern Tagalog Region"] },
  "05": { short: "the Bicol Region", aliases: ["Region 5", "Region V", "Bicol", "Bicol Region"] },
  "06": { short: "Western Visayas", aliases: ["Region 6", "Region VI", "Western Visayas"] },
  "07": { short: "Central Visayas", aliases: ["Region 7", "Region VII", "Central Visayas"] },
  "08": { short: "Eastern Visayas", aliases: ["Region 8", "Region VIII", "Eastern Visayas"] },
  "09": { short: "the Zamboanga Peninsula", aliases: ["Region 9", "Region IX", "Zamboanga Peninsula"] },
  "10": { short: "Northern Mindanao", aliases: ["Region 10", "Region X", "Northern Mindanao"] },
  "11": { short: "the Davao Region", aliases: ["Region 11", "Region XI", "Davao Region"] },
  "12": { short: "SOCCSKSARGEN", aliases: ["Region 12", "Region XII", "SOCCSKSARGEN"] },
  "16": { short: "Caraga", aliases: ["Region 13", "Region XIII", "Caraga"] },
  "19": { short: "BARMM", aliases: ["BARMM", "Bangsamoro", "ARMM"] },
  "18": { short: "Negros Island Region", aliases: ["NIR", "Negros Island Region", "Region 18"] },
};

const PROVINCE_ALIASES: Record<string, string[]> = {
  "Mountain Province": ["Mt. Province", "Mt Province", "Bontoc"],
  Cotabato: ["North Cotabato"],
  "Davao de Oro": ["Compostela Valley", "ComVal"],
  Samar: ["Western Samar"],
  "Dinagat Islands": ["Dinagat"],
  "Tawi-Tawi": ["Tawi Tawi"],
};

// --- Regions -------------------------------------------------------------
const regionItems: Item[] = regions.map((r) => ({
  name: r.name,
  key: `region-${reg2(r.code)}`,
  aliases: REGION_INFO[reg2(r.code)]?.aliases ?? [],
}));

// --- Provinces -----------------------------------------------------------
const provinceItems: Item[] = provinces.map((p) => ({
  name: p.name,
  aliases: [...(PROVINCE_ALIASES[p.name] ?? []), `${p.name} Province`],
  tags: [
    `region:${reg2(p.code)}`,
    `group:${ISLAND_GROUP[reg2(p.code)]}`,
    `letter:${firstLetter(p.name)}`,
  ],
}));

const provinceByCodeEarly = new Map(provinces.map((p) => [p.code, p]));

// --- Cities --------------------------------------------------------------
function cityBase(name: string): string {
  return name
    .replace(/^(Island Garden City of|Science City of|City of)\s+/i, "")
    .replace(/\s+City$/i, "")
    .trim();
}
const CITY_EXTRA: Record<string, string[]> = {
  "Island Garden City of Samal": ["IGACOS"],
  "Quezon City": ["QC", "Kyusi"],
  "City of Manila": ["Maynila"],
  "City of Cebu": ["Sugbo"],
};
const cityNameCount = new Map<string, number>();
cities.forEach((c) => cityNameCount.set(c.name, (cityNameCount.get(c.name) ?? 0) + 1));
const cityItems: Item[] = cities.map((c) => {
  const base = cityBase(c.name);
  const display = /city/i.test(c.name) && !c.name.startsWith("City of") ? c.name : `${base} City`;
  const prov = c.province ? provinceByCodeEarly.get(c.province)?.name : undefined;
  return {
    name: (cityNameCount.get(c.name) ?? 0) > 1 && prov ? `${display} (${prov})` : display,
    key: `city-${c.code}`,
    aliases: [c.name, base, `${base} City`, `City of ${base}`, ...(CITY_EXTRA[c.name] ?? [])],
    tags: [
      `region:${reg2(c.code)}`,
      `group:${ISLAND_GROUP[reg2(c.code)]}`,
      `letter:${firstLetter(base)}`,
      ...(c.province ? [`province:${c.province}`] : []),
    ],
  };
});

// --- Towns (municipalities + cities) per province ------------------------
const provinceByCode = new Map(provinces.map((p) => [p.code, p]));
const townItems: Item[] = [
  ...municipalities.map((m) => {
    const parts = m.name.split(/\s*\(|\)\s*/).filter(Boolean);
    return {
      name: m.name,
      key: `town-${m.code}`,
      aliases: parts.length > 1 ? parts : [],
      tags: [`province:${m.province ?? "ncr"}`, `group:${ISLAND_GROUP[reg2(m.code)]}`],
    };
  }),
  ...cities.map((c) => {
    const base = cityBase(c.name);
    return {
      name: `${base} City`,
      key: `town-${c.code}`,
      aliases: [c.name, base, `City of ${base}`, ...(CITY_EXTRA[c.name] ?? [])],
      tags: [`province:${c.province ?? "ncr"}`, `group:${ISLAND_GROUP[reg2(c.code)]}`],
    };
  }),
];

// --- Questions -----------------------------------------------------------
const qProvinces: SetQuestion[] = [
  { id: "ph-province-any", prompt: "Name a province of the Philippines." },
  { id: "ph-province-luzon", prompt: "Name a province in Luzon.", tags: ["group:luzon"] },
  { id: "ph-province-visayas", prompt: "Name a province in the Visayas.", tags: ["group:visayas"] },
  { id: "ph-province-mindanao", prompt: "Name a province in Mindanao.", tags: ["group:mindanao"] },
];
for (const [code, info] of Object.entries(REGION_INFO)) {
  const n = provinces.filter((p) => reg2(p.code) === code).length;
  if (n >= 4) {
    qProvinces.push({
      id: `ph-province-region-${code}`,
      prompt: `Name a province in ${info.short}.`,
      tags: [`region:${code}`],
    });
  }
}
for (const L of "ABCDILMNSZ") {
  const n = provinces.filter((p) => firstLetter(p.name) === L).length;
  if (n >= 5) {
    qProvinces.push({
      id: `ph-province-letter-${L}`,
      prompt: `Name a Philippine province that starts with the letter ${L}.`,
      tags: [`letter:${L}`],
    });
  }
}

const qCities: SetQuestion[] = [
  { id: "ph-city-any", prompt: "Name a city in the Philippines." },
  { id: "ph-city-luzon", prompt: "Name a city in Luzon.", tags: ["group:luzon"] },
  { id: "ph-city-visayas", prompt: "Name a city in the Visayas.", tags: ["group:visayas"] },
  { id: "ph-city-mindanao", prompt: "Name a city in Mindanao.", tags: ["group:mindanao"] },
];
for (const [code, info] of Object.entries(REGION_INFO)) {
  const n = cities.filter((c) => reg2(c.code) === code).length;
  if (n >= 5) {
    qCities.push({
      id: `ph-city-region-${code}`,
      prompt: code === "13" ? "Name a city in Metro Manila." : `Name a city in ${info.short}.`,
      tags: [`region:${code}`],
    });
  }
}
for (const L of "ABCDGILMNPST") {
  const n = cities.filter((c) => firstLetter(cityBase(c.name)) === L).length;
  if (n >= 6) {
    qCities.push({
      id: `ph-city-letter-${L}`,
      prompt: `Name a Philippine city that starts with the letter ${L}.`,
      tags: [`letter:${L}`],
    });
  }
}

const qTowns: SetQuestion[] = [];
const townCount = new Map<string, number>();
for (const t of townItems) {
  if (typeof t === "object" && !Array.isArray(t)) {
    const tag = t.tags!.find((x) => x.startsWith("province:"))!;
    townCount.set(tag, (townCount.get(tag) ?? 0) + 1);
  }
}
for (const [tag, n] of townCount) {
  const code = tag.split(":")[1];
  const prov = provinceByCode.get(code);
  if (prov && n >= 12) {
    qTowns.push({
      id: `ph-town-${slug(prov.name)}`,
      prompt: `Name a town or city in ${prov.name}.`,
      tags: [tag],
    });
  }
}

writeSet("data/sets/generated/ph-regions.json", {
  id: "ph-region",
  category: "ph-geography",
  sources: SOURCES,
  items: regionItems,
  questions: [{ id: "ph-region-any", prompt: "Name an administrative region of the Philippines." }],
});
writeSet("data/sets/generated/ph-provinces.json", {
  id: "ph-province",
  category: "ph-geography",
  sources: SOURCES,
  items: provinceItems,
  questions: qProvinces,
});
writeSet("data/sets/generated/ph-cities.json", {
  id: "ph-city",
  category: "ph-geography",
  sources: SOURCES,
  items: cityItems,
  questions: qCities,
});
writeSet("data/sets/generated/ph-towns.json", {
  id: "ph-town",
  category: "ph-geography",
  sources: SOURCES,
  items: townItems,
  questions: qTowns,
});
