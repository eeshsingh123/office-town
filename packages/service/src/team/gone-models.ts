import {
  type AgentSettings,
  isGoneModel,
  type NewAgent,
  readableModelId,
  type StartTeamTaskRequest,
} from "@office-town/contract";
import { listHarnesses } from "@office-town/harness";
import type { Store } from "../store/store.ts";
import type { CachedCatalogs, ReadCatalog } from "./catalogs.ts";

export type SavedModel = Pick<AgentSettings, "harness" | "environment" | "model">;

export class GoneModelError extends Error {
  constructor(saved: SavedModel) {
    super(
      `${readableModelId(saved.model ?? "")} is no longer offered by ${harnessName(saved.harness)}. Pick another model to keep working.`,
    );
    this.name = "GoneModelError";
  }
}

const harnessName = (harness: string) =>
  listHarnesses().find((known) => known.harness === harness)?.name ?? harness;

// "OpenCode no longer offers Muse Spark 1.3 Contributor."
export const goneModelText = ({ harness, model }: SavedModel) =>
  `${harnessName(harness)} no longer offers ${readableModelId(model ?? "")}.`;

// A send or a start never waits for a list, so only lists already read count (D-92, D-155).
export function refuseGoneModels(catalogs: CachedCatalogs, saved: readonly SavedModel[]): void {
  const gone = saved.find((one) =>
    isGoneModel(catalogs.known(one.harness, one.environment), one.model),
  );
  if (gone !== undefined) throw new GoneModelError(gone);
}

// Before a run, which starts a CLI anyway; a list that cannot be read flags nothing.
export async function readGoneModel(
  read: ReadCatalog,
  saved: readonly SavedModel[],
): Promise<(SavedModel & { model: string }) | undefined> {
  for (const { harness, environment, model } of saved) {
    if (model === undefined) continue;
    const catalog = await read(harness, environment).catch(() => undefined);
    if (isGoneModel(catalog, model)) return { harness, environment, model };
  }
  return undefined;
}

// Its model comes from the request, else from its template, as when the agent is made.
export function newAgentSettings(store: Store, agent: NewAgent): AgentSettings | undefined {
  if ("settings" in agent) return agent.settings;
  return store.getProfile(agent.profileId)?.settings;
}

// Everyone a team task can start: a whole department, a new lead, or the agents picked.
export function teamSettings(store: Store, team: StartTeamTaskRequest["team"]): AgentSettings[] {
  const ids =
    "departmentId" in team
      ? store.listMembers(team.departmentId).map((member) => member.id)
      : "leadAgentId" in team
        ? [team.leadAgentId, ...team.workerAgentIds]
        : [];
  const lead = "lead" in team ? newAgentSettings(store, team.lead) : undefined;
  return [
    ...(lead === undefined ? [] : [lead]),
    ...ids.flatMap((id) => store.getAgent(id)?.settings ?? []),
  ];
}
