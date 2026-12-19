import { z } from "zod";

export const harnessModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  // The full id a running session reports when `id` is an alias, such as "haiku".
  resolvedId: z.string().min(1).optional(),
  // Who serves the model, for a harness that offers models from several providers.
  provider: z.string().min(1).optional(),
  // Nothing, nothing beyond the user's plan, or a price per use.
  access: z.enum(["free", "plan", "paid"]).optional(),
  // In the harness's own words; empty when it has none.
  efforts: z.array(z.string().min(1)),
  // What it takes besides text; unset when the harness does not say.
  inputs: z.array(z.enum(["image", "pdf"])).optional(),
  // How much of a conversation it reads, when the harness says, so a handover comes before the
  // harness's own compaction from a session's first turn (D-94).
  contextWindow: z.number().int().positive().optional(),
});
export type HarnessModel = z.infer<typeof harnessModelSchema>;

export const harnessCatalogSchema = z.object({
  models: z.array(harnessModelSchema),
  // The harness runs only the models listed, so one it does not list is gone (D-155). Unset where
  // the CLI also takes models its list leaves out, such as Claude Code's full ids.
  complete: z.literal(true).optional(),
});
export type HarnessCatalog = z.infer<typeof harnessCatalogSchema>;

// The default and the harness's own aliases resolve in the CLI, so they never go.
const DEFAULT_MODEL = "default";

// A saved model its harness no longer offers. Only a full list that was read and names other
// models says so: a failed or empty read never flags one (D-155).
export function isGoneModel(catalog: HarnessCatalog | undefined, model: string | undefined) {
  if (model === undefined || model === DEFAULT_MODEL) return false;
  if (catalog?.complete !== true || catalog.models.length === 0) return false;
  return !catalog.models.some((known) => known.id === model || known.resolvedId === model);
}

// For a model no list names any more: "claude-haiku-5-5" and "opencode-go/longcat-2.5-free" read
// as "Haiku 5.5" and "Longcat 2.5 Free".
export function readableModelId(id: string): string {
  const words = (id.split("/").at(-1) ?? id)
    .replace(/^claude-/, "")
    .replace(/-\d{8}$/, "")
    .split("-");
  return words
    .reduce<string[]>((parts, word) => {
      const previous = parts.at(-1);
      if (/^\d+$/.test(word) && previous !== undefined && /\d$/.test(previous)) {
        parts[parts.length - 1] = `${previous}.${word}`;
      } else parts.push(word);
      return parts;
    }, [])
    .map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`)
    .join(" ");
}
