import {
  type AgentRecord,
  type AgentSettings,
  type HarnessCatalog,
  isGoneModel,
  readableModelId,
} from "@office-town/contract";
import { type ReactNode, useEffect, useState } from "react";
import { environmentKey, readCatalog } from "../../api/catalogs.ts";
import { api } from "../../api/client.ts";
import { useApp } from "../../store/app-store.ts";
import menu from "../../ui/Menu.module.css";
import { Notice } from "../../ui/Notice.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { ModelChip } from "../new-task/ModelChip.tsx";

type Saved = Pick<AgentSettings, "harness" | "environment" | "model">;
export type GoneModel = Saved & { model: string };

const keyOf = (saved: Saved) => `${saved.harness}|${environmentKey(saved.environment)}`;

// The first of these saved on a model its AI app no longer offers. Only lists read since this
// launch count, never one kept from an earlier one, so a model that came back raises no alarm
// (D-155).
export function useGoneModel(list: readonly Saved[]): GoneModel | undefined {
  const [catalogs, setCatalogs] = useState<Record<string, HarnessCatalog>>({});
  const wanted = [...new Set(list.filter((saved) => saved.model !== undefined).map(keyOf))].join(
    ",",
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `wanted` stands for the list
  useEffect(() => {
    let current = true;
    for (const saved of list) {
      if (saved.model === undefined) continue;
      const key = keyOf(saved);
      readCatalog(saved.harness, saved.environment)
        .then((catalog) => {
          if (current) setCatalogs((known) => ({ ...known, [key]: catalog }));
        })
        // A list that cannot be read flags nothing.
        .catch(() => undefined);
    }
    return () => {
      current = false;
    };
  }, [wanted]);
  const gone = list.find((saved) => isGoneModel(catalogs[keyOf(saved)], saved.model));
  return gone?.model === undefined ? undefined : { ...gone, model: gone.model };
}

// Its name, and its AI app's, for the warning.
export function useGoneWords(
  gone: GoneModel | undefined,
): { model: string; app: string } | undefined {
  const app = useApp(
    (state) => state.harnesses.find((known) => known.harness === gone?.harness)?.name,
  );
  if (gone === undefined) return undefined;
  return { model: readableModelId(gone.model), app: app ?? gone.harness };
}

export function GoneModelNote({
  gone,
  actions,
}: {
  gone: GoneModel | undefined;
  // The picker, where it is not already beside the note.
  actions?: ReactNode;
}) {
  const words = useGoneWords(gone);
  if (words === undefined) return null;
  return (
    <Notice title={`${words.model} is no longer offered by ${words.app}`} actions={actions}>
      Pick another model to keep working.
    </Notice>
  );
}

// Where an agent is messaged: the note, with a picker that saves the agent's new model at once.
export function AgentGoneModel({
  agent,
  gone,
}: {
  agent: AgentRecord;
  gone: GoneModel | undefined;
}) {
  const pick = (next: AgentSettings) => {
    const { instructions, autonomy } = agent.settings;
    const settings = {
      ...next,
      ...(instructions === undefined ? {} : { instructions }),
      ...(autonomy === undefined ? {} : { autonomy }),
    };
    api
      .updateAgent(agent.id, { colour: agent.colour, purpose: agent.purpose ?? "", settings })
      .catch((failure: unknown) =>
        showToast(failure instanceof Error ? failure.message : String(failure)),
      );
  };
  return (
    <GoneModelNote
      gone={gone}
      actions={
        <ModelChip
          value={agent.settings}
          recent={[]}
          onChange={pick}
          triggerClassName={menu.chip}
        />
      }
    />
  );
}
