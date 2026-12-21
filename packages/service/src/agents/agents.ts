import { type AgentRecord, type Autonomy, type NewAgent, shownName } from "@office-town/contract";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { handleOf, type Identity, randomColour, slugOf } from "./names.ts";

// Named after its role or focus, such as "Gameplay Developer"; a name another agent shows gets a
// number ("Gameplay Developer 2"), and so does the handle once it is taken (D-164).
export function freeIdentity(store: Store, wanted: string): Identity {
  const base = wanted.trim().replace(/\s+/g, " ").slice(0, 36) || "Agent";
  const shown = new Set(store.listAgents().map((agent) => shownName(agent).toLowerCase()));
  let count = 1;
  while (shown.has((count > 1 ? `${base} ${count}` : base).toLowerCase())) count += 1;
  const slug = slugOf(base);
  let at = count;
  while (store.isNameTaken(handleOf(slug, at))) at += 1;
  return {
    name: handleOf(slug, at),
    displayName: count > 1 ? `${base} ${count}` : base,
    colour: randomColour(),
  };
}

interface AgentPlace {
  // Given instead of the profile's name, such as a team's lead.
  role?: string;
  // Its display name; absent takes the role, else the profile's name.
  name?: string;
  // The level it works at while it has no department.
  autonomy: Autonomy;
  guest?: true;
}

// One made from a template gets a copy of it, so a later edit of the template leaves it as it is.
export function createAgent(store: Store, agent: NewAgent, place: AgentPlace): AgentRecord {
  const profile = agent.profileId === undefined ? undefined : store.getProfile(agent.profileId);
  const identity = freeIdentity(store, place.name ?? place.role ?? profile?.name ?? "Assistant");
  const named = {
    autonomy: place.autonomy,
    ...(place.role === undefined ? {} : { role: place.role }),
    ...(place.guest ? { guest: place.guest } : {}),
  };
  const settings = "settings" in agent ? agent.settings : undefined;
  if (agent.profileId === undefined && settings !== undefined) {
    return store.createAgent({ ...identity, ...named, settings });
  }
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
