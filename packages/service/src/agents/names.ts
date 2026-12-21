import { randomInt } from "node:crypto";
import { type AgentColour, agentColours } from "@office-town/contract";

// Real first names from many places, easy to say and type; none is a common word, a product or a
// role, so a name never reads as an instruction (D-161).
export const FIRST_NAMES = [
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

// "@kai", then "@kai-2" once "@kai" is taken.
export const handleOf = (first: string, count = 1): string =>
  `@${first.toLowerCase()}${count > 1 ? `-${count}` : ""}`;

export const randomColour = (): AgentColour => colourAt(randomInt(agentColours.length));

export const pickOne = <T>(items: readonly T[]): T | undefined => items[randomInt(items.length)];
