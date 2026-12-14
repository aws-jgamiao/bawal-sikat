/**
 * Science sets: chemical elements (IUPAC periodic table), solar system bodies
 * (IAU), and the 88 IAU constellations. Facts are public domain; the lists are
 * typed out from the cited references. Run: npx tsx scripts/sources/science.ts
 */
import { writeSet, type Item } from "./common";

// symbol, name, group tag
const E = `H Hydrogen nonmetal|He Helium noble|Li Lithium alkali|Be Beryllium alkaline|B Boron metalloid|C Carbon nonmetal|N Nitrogen nonmetal|O Oxygen nonmetal|F Fluorine halogen|Ne Neon noble|Na Sodium alkali|Mg Magnesium alkaline|Al Aluminium post|Si Silicon metalloid|P Phosphorus nonmetal|S Sulfur nonmetal|Cl Chlorine halogen|Ar Argon noble|K Potassium alkali|Ca Calcium alkaline|Sc Scandium transition|Ti Titanium transition|V Vanadium transition|Cr Chromium transition|Mn Manganese transition|Fe Iron transition|Co Cobalt transition|Ni Nickel transition|Cu Copper transition|Zn Zinc transition|Ga Gallium post|Ge Germanium metalloid|As Arsenic metalloid|Se Selenium nonmetal|Br Bromine halogen|Kr Krypton noble|Rb Rubidium alkali|Sr Strontium alkaline|Y Yttrium transition|Zr Zirconium transition|Nb Niobium transition|Mo Molybdenum transition|Tc Technetium transition|Ru Ruthenium transition|Rh Rhodium transition|Pd Palladium transition|Ag Silver transition|Cd Cadmium transition|In Indium post|Sn Tin post|Sb Antimony metalloid|Te Tellurium metalloid|I Iodine halogen|Xe Xenon noble|Cs Caesium alkali|Ba Barium alkaline|La Lanthanum lanthanide|Ce Cerium lanthanide|Pr Praseodymium lanthanide|Nd Neodymium lanthanide|Pm Promethium lanthanide|Sm Samarium lanthanide|Eu Europium lanthanide|Gd Gadolinium lanthanide|Tb Terbium lanthanide|Dy Dysprosium lanthanide|Ho Holmium lanthanide|Er Erbium lanthanide|Tm Thulium lanthanide|Yb Ytterbium lanthanide|Lu Lutetium lanthanide|Hf Hafnium transition|Ta Tantalum transition|W Tungsten transition|Re Rhenium transition|Os Osmium transition|Ir Iridium transition|Pt Platinum transition|Au Gold transition|Hg Mercury transition|Tl Thallium post|Pb Lead post|Bi Bismuth post|Po Polonium post|At Astatine halogen|Rn Radon noble|Fr Francium alkali|Ra Radium alkaline|Ac Actinium actinide|Th Thorium actinide|Pa Protactinium actinide|U Uranium actinide|Np Neptunium actinide|Pu Plutonium actinide|Am Americium actinide|Cm Curium actinide|Bk Berkelium actinide|Cf Californium actinide|Es Einsteinium actinide|Fm Fermium actinide|Md Mendelevium actinide|No Nobelium actinide|Lr Lawrencium actinide|Rf Rutherfordium transition|Db Dubnium transition|Sg Seaborgium transition|Bh Bohrium transition|Hs Hassium transition|Mt Meitnerium transition|Ds Darmstadtium transition|Rg Roentgenium transition|Cn Copernicium transition|Nh Nihonium post|Fl Flerovium post|Mc Moscovium post|Lv Livermorium post|Ts Tennessine halogen|Og Oganesson noble`;

const SPELLING: Record<string, string[]> = {
  Aluminium: ["Aluminum"],
  Sulfur: ["Sulphur"],
  Caesium: ["Cesium"],
  Iron: ["Bakal"],
  Gold: ["Ginto"],
  Silver: ["Pilak"],
  Copper: ["Tanso"],
  Tin: ["Lata"],
};

const METAL_GROUPS = new Set(["alkali", "alkaline", "transition", "post", "lanthanide", "actinide"]);
const elements: Item[] = E.split("|").map((row, i) => {
  const [sym, name, group] = row.split(" ");
  return {
    name,
    key: sym.toLowerCase(),
    aliases: [sym, ...(SPELLING[name] ?? [])],
    tags: [
      `group:${group}`,
      ...(METAL_GROUPS.has(group) ? ["metal"] : []),
      ...(i < 36 ? ["first36"] : []),
      ...(name.endsWith("ium") ? ["ium"] : []),
      ...(name.endsWith("gen") ? ["gen"] : []),
    ],
  };
});
if (elements.length !== 118) throw new Error(`expected 118 elements, got ${elements.length}`);

writeSet("data/sets/generated/elements.json", {
  id: "element",
  category: "science",
  sources: [
    { title: "IUPAC Periodic Table of the Elements", url: "https://iupac.org/what-we-do/periodic-table-of-elements/", license: "Facts (public domain)" },
  ],
  items: elements,
  questions: [
    { id: "element-any", prompt: "Name a chemical element (name or symbol).", difficulty: "easy" },
    { id: "element-first36", prompt: "Name one of the first 36 elements of the periodic table (hydrogen to krypton).", tags: ["first36"] },
    { id: "element-metal", prompt: "Name a metal on the periodic table.", tags: ["metal"] },
    { id: "element-transition", prompt: "Name a transition metal.", tags: ["group:transition"] },
    { id: "element-noble", prompt: "Name a noble gas.", tags: ["group:noble"] },
    { id: "element-alkali", prompt: "Name an alkali metal (Group 1, not hydrogen).", tags: ["group:alkali"] },
    { id: "element-alkaline", prompt: "Name an alkaline earth metal (Group 2).", tags: ["group:alkaline"] },
    { id: "element-halogen", prompt: "Name a halogen (Group 17).", tags: ["group:halogen"] },
    { id: "element-lanthanide", prompt: "Name a lanthanide (rare earth).", tags: ["group:lanthanide"] },
    { id: "element-actinide", prompt: "Name an actinide.", tags: ["group:actinide"] },
    { id: "element-ium", prompt: "Name a chemical element whose name ends in -ium.", tags: ["ium"] },
  ],
});

// Solar system -------------------------------------------------------------
const solar: Item[] = [
  { name: "Mercury", tags: ["planet"] },
  { name: "Venus", tags: ["planet"] },
  { name: "Earth", aliases: ["Daigdig", "Mundo"], tags: ["planet"] },
  { name: "Mars", tags: ["planet"] },
  { name: "Jupiter", tags: ["planet"] },
  { name: "Saturn", tags: ["planet"] },
  { name: "Uranus", tags: ["planet"] },
  { name: "Neptune", tags: ["planet"] },
  { name: "Pluto", tags: ["dwarf"] },
  { name: "Ceres", tags: ["dwarf"] },
  { name: "Eris", tags: ["dwarf"] },
  { name: "Haumea", tags: ["dwarf"] },
  { name: "Makemake", tags: ["dwarf"] },
];
writeSet("data/sets/generated/solar-system.json", {
  id: "solar",
  category: "science",
  sources: [
    { title: "IAU: The eight planets and the five recognised dwarf planets", url: "https://www.iau.org/public/themes/pluto/", license: "Facts (public domain)" },
  ],
  items: solar,
  questions: [
    { id: "solar-planet-or-dwarf", prompt: "Name a planet or dwarf planet in our solar system." },
    { id: "solar-planet", prompt: "Name a planet in our solar system.", tags: ["planet"] },
  ],
});

// Constellations -----------------------------------------------------------
const CONST = `Andromeda|Antlia|Apus|Aquarius|Aquila|Ara|Aries|Auriga|Boötes|Caelum|Camelopardalis|Cancer|Canes Venatici|Canis Major|Canis Minor|Capricornus|Carina|Cassiopeia|Centaurus|Cepheus|Cetus|Chamaeleon|Circinus|Columba|Coma Berenices|Corona Australis|Corona Borealis|Corvus|Crater|Crux|Cygnus|Delphinus|Dorado|Draco|Equuleus|Eridanus|Fornax|Gemini|Grus|Hercules|Horologium|Hydra|Hydrus|Indus|Lacerta|Leo|Leo Minor|Lepus|Libra|Lupus|Lynx|Lyra|Mensa|Microscopium|Monoceros|Musca|Norma|Octans|Ophiuchus|Orion|Pavo|Pegasus|Perseus|Phoenix|Pictor|Pisces|Piscis Austrinus|Puppis|Pyxis|Reticulum|Sagitta|Sagittarius|Scorpius|Sculptor|Scutum|Serpens|Sextans|Taurus|Telescopium|Triangulum|Triangulum Australe|Tucana|Ursa Major|Ursa Minor|Vela|Virgo|Volans|Vulpecula`;
const CONST_ALIASES: Record<string, string[]> = {
  "Ursa Major": ["Big Dipper", "Great Bear"],
  "Ursa Minor": ["Little Dipper", "Little Bear"],
  Crux: ["Southern Cross"],
  Scorpius: ["Scorpio"],
  Capricornus: ["Capricorn"],
  Orion: ["Orion the Hunter"],
};
const constellations: Item[] = CONST.split("|").map((n) => ({ name: n, aliases: CONST_ALIASES[n] ?? [] }));
if (constellations.length !== 88) throw new Error(`expected 88 constellations, got ${constellations.length}`);
writeSet("data/sets/generated/constellations.json", {
  id: "constellation",
  category: "science",
  sources: [{ title: "IAU: The Constellations", url: "https://www.iau.org/public/themes/constellations/", license: "Facts (public domain)" }],
  items: constellations,
  questions: [{ id: "constellation-any", prompt: "Name one of the 88 official constellations." }],
});
