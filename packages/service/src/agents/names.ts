import { randomInt } from "node:crypto";
import { type AgentColour, agentColours } from "@office-town/contract";

// Names M3 gave its agents, kept so an old task's agent is named as before.
const FIRST_NAMES = [
  "Aisha Alex Amara Anya Arjun Ava Ben Cleo Dara Diego Elena Eli Ella Emma Ezra Farah",
  "Felix Finn Hana Hugo Iman Ines Iris Isaac Jonah Jun Kai Kenji Lana Leila Lena Leo",
  "Lucas Malik Mateo Maya Mei Milo Mina Nadia Naomi Nico Nina Noah Nora Omar Owen Priya",
  "Ravi Rhea Rosa Sam Sara Sofia Tara Theo Tomas Uma Vera Wren Yara Yusuf Zara Zoe",
]
  .join(" ")
  .split(" ");

export interface Identity {
  name: string;
  displayName?: string;
  colour: AgentColour;
}

// FNV-1a over the text, as M3's app named an agent by its first session's id.
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return value;
}

const colourAt = (index: number): AgentColour =>
  agentColours[index % agentColours.length]?.value ?? agentColours[0].value;

// The name and colour M3 showed for a task, so an agent keeps them once it is stored.
export function identityOf(seed: string): Identity {
  const value = hash(seed);
  const first = FIRST_NAMES[value % FIRST_NAMES.length] ?? "agent";
  const number = String((value >>> 11) % 10_000).padStart(4, "0");
  return { name: `@${first.toLowerCase()}-${number}`, colour: colourAt(value >>> 8) };
}

// New people get a common first and last name that is easy to read (D-170).
const GIVEN = [
  "Maya Sam Ben Leo Nina Emma Noah Ava Lucas Sofia Owen Nora Theo Ella Adam Julia",
  "Daniel Sara David Laura Omar Priya Arjun Ravi Mei Jun Kai Hana Amy Tom Kate Lisa",
  "Paul Eva Alex Mia Ryan Zoe Luis Elena Diego Rosa Marco Clara Hugo Felix Vera Nadia",
  "Aisha Ali Leila Tara Nico Rita Ivan Erik Ida Peter Lena Henry Anna Jonah Isaac Chloe",
]
  .join(" ")
  .split(" ");

// Family names from many places; none is a word, a product or a job.
const FAMILY = [
  "Patel Shah Mehta Rao Iyer Sharma Khan Haddad Chen Wang Liu Zhang Lin Huang Tanaka Sato",
  "Kato Mori Kim Choi Nguyen Tran Lee Santos Silva Costa Pereira Alves Ramos Vargas Garcia Lopez",
  "Torres Diaz Ortiz Romero Navarro Medina Ruiz Herrera Rossi Russo Ricci Bianchi Moreau Girard Dubois Weber",
  "Becker Keller Wagner Novak Kowalski Petrov Jensen Larsen Nilsen Murphy Kelly Walsh Bennett Harris Mensah Diallo",
]
  .join(" ")
  .split(" ");

const pick = (names: readonly string[]): string => names[randomInt(names.length)] ?? "Sam";

// "Maya Patel" is "maya-patel".
export const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 28)
    .replace(/^-+|-+$/g, "") || "agent";

// "@tester", then "@tester-2" once "@tester" is taken.
export const handleOf = (slug: string, count = 1): string =>
  `@${slug}${count > 1 ? `-${count}` : ""}`;

export interface PersonName {
  name: string;
  displayName: string;
}

const TRIES = 12;
const INITIALS = "ABCDEFGHJKLMNPRSTW";

// A random free name; past a few taken ones, a middle initial ("Maya K. Patel") keeps it human.
export function freshName(isFree: (named: PersonName) => boolean): PersonName {
  const of = (first: string, last: string, initial?: string): PersonName => ({
    name: handleOf(slugOf([first, initial, last].filter(Boolean).join(" "))),
    displayName: [first, initial === undefined ? undefined : `${initial}.`, last]
      .filter(Boolean)
      .join(" "),
  });
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const named = of(pick(GIVEN), pick(FAMILY));
    if (isFree(named)) return named;
  }
  const first = pick(GIVEN);
  const last = pick(FAMILY);
  for (const initial of INITIALS) {
    const named = of(first, last, initial);
    if (isFree(named)) return named;
  }
  // Only reached with thousands of people: a number then.
  return {
    name: handleOf(slugOf(`${first} ${last}`), 2 + randomInt(9_000)),
    displayName: `${first} ${last}`,
  };
}

// A last name for an older person whose first name another shows (D-170).
export const familyName = (): string => pick(FAMILY);

// The colour fewest of `used` have, the preferred one when it ties, else one at random among ties.
export function leastUsedColour(used: readonly string[], preferred?: AgentColour): AgentColour {
  const counts = new Map<AgentColour, number>(agentColours.map(({ value }) => [value, 0]));
  // A colour the user picked themselves stays, unless someone already has it.
  if (preferred !== undefined && !counts.has(preferred) && !used.includes(preferred)) {
    return preferred;
  }
  for (const colour of used) {
    const known = counts.get(colour as AgentColour);
    if (known !== undefined) counts.set(colour as AgentColour, known + 1);
  }
  const fewest = Math.min(...counts.values());
  const free = [...counts].filter(([, count]) => count === fewest).map(([colour]) => colour);
  if (preferred !== undefined && free.includes(preferred)) return preferred;
  return free[randomInt(free.length)] ?? agentColours[0].value;
}
