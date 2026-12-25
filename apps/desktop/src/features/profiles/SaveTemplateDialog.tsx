import type { AgentColour, AgentSettings } from "@office-town/contract";
import { Dialog } from "radix-ui";
import { type FormEvent, useState } from "react";
import { navigate } from "../../store/app-store.ts";
import { clearDrafts, useDraft } from "../../store/drafts.ts";
import { saveTemplate } from "../../store/templates.ts";
import { Button } from "../../ui/Button.tsx";
import dialog from "../../ui/Dialog.module.css";
import { DialogContent } from "../../ui/DialogContent.tsx";
import form from "../../ui/Form.module.css";
import { showToast } from "../../ui/Toast.tsx";

export interface TemplateSource {
  // Such as "@mae-0427", or a new team member's role.
  who: string;
  // A first guess at the template's name, such as the agent's role.
  name: string;
  job: string;
  colour: AgentColour;
  settings: AgentSettings;
}

interface SaveTemplateDialogProps {
  source: TemplateSource;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SaveTemplateDialog({ source, open, onOpenChange }: SaveTemplateDialogProps) {
  const { who } = source;
  const draft = `save-template.${who}`;
  const [name, setName] = useDraft(draft, source.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      const saved = await saveTemplate(undefined, {
        name: name.trim(),
        role: source.job.trim(),
        colour: source.colour,
        settings: source.settings,
      });
      clearDrafts(draft);
      onOpenChange(false);
      showToast(`Saved “${saved.name}” as a template.`, {
        label: "See templates",
        run: () => navigate({ name: "templates" }),
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialog.overlay} />
        <DialogContent className={dialog.content}>
          <Dialog.Title className={dialog.title}>Save {who} as a template</Dialog.Title>
          <form className={form.form} onSubmit={save}>
            <label className={form.field} htmlFor="save-template-name">
              <span className={form.label}>Template name</span>
              <input
                id="save-template-name"
                className={form.input}
                value={name}
                required
                placeholder="For example: Frontend builder"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            {error === undefined ? null : (
              <p className={form.error} role="alert">
                {error}
              </p>
            )}
            <div className={form.actions}>
              <Dialog.Close asChild>
                <Button variant="ghost" onClick={() => clearDrafts(draft)}>
                  Cancel
                </Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={saving || name.trim() === ""}>
                Save template
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
