import type { AgentColour, AgentRecord, Autonomy, NewAgent } from "@office-town/contract";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { freshName, handleOf, leastUsedColour, type PersonName, slugOf } from "./names.ts";

// How many of the newest agents a new solo agent's colour is kept apart from.
const RECENT = 12;

// A name the user typed is kept, its handle numbered once taken. Else a free first and last name,
// whose handle is its slug, so one indexed lookup tells it is free (D-170).
export function freeName(store: Store, given?: string, skip?: ReadonlySet<string>): PersonName {
  const typed = given?.trim().replace(/\s+/g, " ").slice(0, 40);
  if (typed) {
    const slug = slugOf(typed);
    let at = 1;
    while (store.isNameTaken(handleOf(slug, at))) at += 1;
    return { name: handleOf(slug, at), displayName: typed };
  }
  return freshName(
    ({ name, displayName }) =>
      !skip?.has(displayName.toLowerCase()) && !store.isNameTaken(name, displayName),
  );
}

// The colour fewest of its department have, else fewest of the newest agents (D-170).
export function freeColour(
  store: Store,
  departmentId?: string,
  preferred?: AgentColour,
): AgentColour {
  const used =
    departmentId === undefined
      ? store.recentColours(RECENT)
      : store.listMembers(departmentId).map((member) => member.colour);
  return leastUsedColour(used, preferred);
}

interface AgentPlace {
  // Given instead of the profile's name, such as a team's lead.
  role?: string;
  // A name the user typed; absent picks a free one.
  name?: string;
  // The level it works at while it has no department.
  autonomy: Autonomy;
  guest?: true;
}

// One made from a template gets a copy of it, so a later edit of the template leaves it as it is.
export function createAgent(store: Store, agent: NewAgent, place: AgentPlace): AgentRecord {
  const profile = agent.profileId === undefined ? undefined : store.getProfile(agent.profileId);
  const identity = freeName(store, place.name);
  const named = {
    autonomy: place.autonomy,
    ...(place.role === undefined ? {} : { role: place.role }),
    ...(place.guest ? { guest: place.guest } : {}),
  };
  const settings = "settings" in agent ? agent.settings : undefined;
  if (agent.profileId === undefined && settings !== undefined) {
    return store.createAgent({ ...identity, colour: freeColour(store), ...named, settings });
  }
  if (profile === undefined) throw new RecordNotFoundError("profile");
  return store.createAgent({
    ...identity,
    colour: freeColour(store, undefined, profile.colour),
    role: profile.name,
    ...(profile.role === "" ? {} : { purpose: profile.role }),
    ...named,
    profileId: profile.id,
    // A filled-in template keeps its notes and level unless the request gives its own.
    settings:
      settings === undefined
        ? profile.settings
        : {
            ...(profile.settings.instructions === undefined
              ? {}
              : { instructions: profile.settings.instructions }),
            ...(profile.settings.autonomy === undefined
              ? {}
              : { autonomy: profile.settings.autonomy }),
            ...settings,
          },
  });
}
