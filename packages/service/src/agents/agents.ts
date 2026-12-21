import { type AgentRecord, type Autonomy, type NewAgent, shownName } from "@office-town/contract";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { FIRST_NAMES, handleOf, type Identity, pickOne, randomColour } from "./names.ts";

// A first name no agent shows yet, so names stay unique until every one is used; then a taken
// one, with a number on its handle only ("@kai-2"), never on the name people see.
export function freeIdentity(store: Store): Identity {
  const shown = new Set(store.listAgents().map((agent) => shownName(agent).toLowerCase()));
  const free = FIRST_NAMES.filter(
    (first) => !shown.has(first.toLowerCase()) && !store.isNameTaken(handleOf(first)),
  );
  const first = pickOne(free.length > 0 ? free : FIRST_NAMES) ?? "Agent";
  let count = 1;
  while (store.isNameTaken(handleOf(first, count))) count += 1;
  return { name: handleOf(first, count), displayName: first, colour: randomColour() };
}

interface AgentPlace {
  // Given instead of the profile's name, such as a team's lead.
  role?: string;
  // The level it works at while it has no department.
  autonomy: Autonomy;
  guest?: true;
}

// One made from a template gets a copy of it, so a later edit of the template leaves it as it is.
export function createAgent(store: Store, agent: NewAgent, place: AgentPlace): AgentRecord {
  const identity = freeIdentity(store);
  const named = {
    autonomy: place.autonomy,
    ...(place.role === undefined ? {} : { role: place.role }),
    ...(place.guest ? { guest: place.guest } : {}),
  };
  const settings = "settings" in agent ? agent.settings : undefined;
  if (agent.profileId === undefined && settings !== undefined) {
    return store.createAgent({ ...identity, ...named, settings });
  }
  const profile = store.getProfile(agent.profileId ?? "");
  if (profile === undefined) throw new RecordNotFoundError("profile");
  return store.createAgent({
    name: identity.name,
    ...(identity.displayName === undefined ? {} : { displayName: identity.displayName }),
    colour: profile.colour,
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
