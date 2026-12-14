/**
 * Turns the raw "name | ... | aliases" extracts in data/raw/ into set files.
 * Run: npx tsx scripts/sources/raw-lists.ts
 */
import { readFileSync } from "node:fs";
import { writeSet, type Item } from "./common";

const rows = (f: string) =>
  readFileSync(`data/raw/${f}`, "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => l.split("|").map((x) => x.trim()));
const split = (s?: string) => (s ? s.split(";").map((x) => x.trim()).filter(Boolean) : []);
const W = (url: string, title: string) => ({ title: `${title} (Wikipedia)`, url, license: "CC BY-SA 4.0" });

// National Artists -----------------------------------------------------------
const FIELD: Record<string, string> = {
  Literature: "lit", Music: "music", "Visual Arts": "visual", Film: "film", Dance: "dance",
  Theater: "theater", Architecture: "arch",
};
const artists: Item[] = rows("national-artists.txt").map(([name, field, , common]) => {
  const surname = name.replace(/\s+(Jr\.|Sr\.)$/, "").split(/\s+/).pop()!;
  return {
    name,
    aliases: split(common),
    tags: Object.entries(FIELD).filter(([k]) => field.includes(k)).map(([, v]) => `field:${v}`),
    key: name.toLowerCase().replace(/[^a-z]+/g, "-") + (surname ? "" : ""),
  };
});
writeSet("data/sets/generated/national-artists.json", {
  id: "national-artist",
  category: "celebrities",
  sources: [W("https://en.wikipedia.org/wiki/National_Artist_of_the_Philippines", "National Artist of the Philippines")],
  items: artists,
  questions: [
    { id: "national-artist-any", prompt: "Name a National Artist of the Philippines." },
    { id: "national-artist-lit", prompt: "Name a National Artist for Literature.", tags: ["field:lit"] },
    { id: "national-artist-music", prompt: "Name a National Artist for Music.", tags: ["field:music"] },
    { id: "national-artist-visual", prompt: "Name a National Artist for Visual Arts.", tags: ["field:visual"] },
    { id: "national-artist-film", prompt: "Name a National Artist for Film.", tags: ["field:film"] },
  ],
});

// OPM groups -------------------------------------------------------------------
const groups: Item[] = rows("ph-music-groups.txt").map(([name, tags, aliases]) => ({
  name,
  aliases: split(aliases),
  tags: ["group", ...split(tags)],
}));
writeSet("data/sets/generated/opm-groups.json", {
  id: "opm-group",
  category: "opm",
  sources: [
    W("https://en.wikipedia.org/wiki/List_of_Pinoy_rock_groups", "List of Philippine-based music groups"),
    W("https://en.wikipedia.org/wiki/Pinoy_pop", "Pinoy pop"),
  ],
  items: groups,
  questions: [
    { id: "opm-band-any", prompt: "Name an OPM band or music group.", difficulty: "easy" },
    { id: "opm-idol-group", prompt: "Name a Filipino boy group or girl group (P-pop or classic).", tags: ["idol"] },
  ],
});

// OPM solo singers -------------------------------------------------------------
const singers: Item[] = rows("ph-singers.txt").map(([name, aliases]) => ({ name, aliases: split(aliases) }));
writeSet("data/sets/generated/opm-singers.json", {
  id: "opm-singer",
  category: "opm",
  sources: [W("https://en.wikipedia.org/wiki/Pinoy_pop", "Pinoy pop")],
  items: singers,
  questions: [{ id: "opm-singer-any", prompt: "Name an OPM solo singer." }],
});

// Dog breeds -------------------------------------------------------------------
const DOG_ALIASES: Record<string, string[]> = {
  "Labrador Retriever": ["Labrador", "Lab"],
  "Golden Retriever": ["Golden"],
  "German Shepherd": ["GSD", "German Shepherd Dog", "Alsatian"],
  "Siberian Husky": ["Husky"],
  Dobermann: ["Doberman", "Doberman Pinscher"],
  "St. Bernard": ["Saint Bernard"],
  Askal: ["Aspin", "Asong Pinoy"],
  Bulldog: ["English Bulldog", "British Bulldog"],
  Pomeranian: ["Pom"],
  "Shih Tzu": ["Shitzu", "Shih-tzu"],
  "Yorkshire Terrier": ["Yorkie"],
  "Cardigan Welsh Corgi": ["Corgi"],
  "Pembroke Welsh Corgi": ["Welsh Corgi"],
  "American Pit Bull Terrier": ["Pitbull", "Pit Bull"],
  "Bichon Frisé": ["Bichon"],
  "Jack Russell Terrier": ["Jack Russell"],
  "Cavalier King Charles Spaniel": ["Cavalier"],
  "Dachshund": ["Wiener dog", "Sausage dog"],
  "Alaskan Malamute": ["Malamute"],
  "Chow Chow": ["Chow"],
  "Pyrenean Mountain Dog": ["Great Pyrenees"],
  "Xoloitzcuintle": ["Xolo", "Mexican Hairless"],
};
const dogs: Item[] = rows("dog-breeds.txt").map(([name]) => ({ name, aliases: DOG_ALIASES[name] ?? [] }));
writeSet("data/sets/generated/dog-breeds.json", {
  id: "dog-breed",
  category: "animals",
  sources: [W("https://en.wikipedia.org/wiki/List_of_dog_breeds", "List of dog breeds")],
  items: dogs,
  questions: [{ id: "dog-breed-any", prompt: "Name a dog breed.", difficulty: "easy" }],
});
