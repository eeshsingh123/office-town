import type { AutomationPreview, AutomationTask, Trigger } from "@office-town/contract";
import { useEffect, useState } from "react";
import { api } from "../../api/client.ts";

const PREVIEW_DELAY_MS = 250;

// The next runs and what Save would say, read from the core as the form changes.
export function usePreview(
  id: string | undefined,
  task: AutomationTask | undefined,
  trigger: Trigger | undefined,
): AutomationPreview | undefined {
  const [preview, setPreview] = useState<AutomationPreview>();
  const key = JSON.stringify([trigger, task === undefined ? null : task]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key holds the trigger and task
  useEffect(() => {
    if (trigger === undefined) {
      setPreview(undefined);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      api
        .previewAutomation({
          ...(id === undefined ? {} : { id }),
          ...(task === undefined ? {} : { task }),
          trigger,
        })
        .then((answer) => {
          if (current) setPreview(answer);
        })
        .catch((failure: unknown) => console.warn("Could not preview the automation.", failure));
    }, PREVIEW_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, id]);
  return preview;
}
