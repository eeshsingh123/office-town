import type { AgentSettings, HarnessModel } from "@office-town/contract";
import { useApp } from "../../store/app-store.ts";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import styles from "./ModelTag.module.css";
import { useModelsFor } from "./model-line.ts";
import { effortLabel, modelLine, modelName } from "./model-name.ts";

interface ModelTagProps {
  settings: Pick<AgentSettings, "harness" | "environment" | "model" | "effort">;
  // Given by a list of many (useModels), so each AI app's model list is read once.
  models?: readonly HarnessModel[] | undefined;
  className?: string | undefined;
}

// Who runs it, as the model chip shows it: the app's logo (named on hover), the model and the
// effort apart, so no line strings them into a sentence.
export function ModelTag({ settings, models, className }: ModelTagProps) {
  const harnesses = useApp((state) => state.harnesses);
  const own = useModelsFor(models === undefined ? settings : undefined);
  const list = models ?? own;
  return (
    <span
      className={className === undefined ? styles.tag : `${styles.tag} ${className}`}
      title={modelLine(settings, harnesses, list)}
    >
      <ProviderLogo harness={settings.harness} size="sm" />
      <span className={styles.name}>{modelName(list, settings.model) ?? "Default model"}</span>
      {settings.effort === undefined ? null : (
        <span className={styles.effort}>{effortLabel(settings.effort)}</span>
      )}
    </span>
  );
}
