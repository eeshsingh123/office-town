import type { AgentColour, ProfileRecord } from "@office-town/contract";
import { BookmarkPlus, Copy, IdCard, SwatchBook, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useId, useState } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { MoreMenu } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import dialog from "../../ui/Dialog.module.css";
import form from "../../ui/Form.module.css";
import { MarkdownField } from "../../ui/MarkdownField.tsx";
import { ImproveField, ImprovePanel, useImprove } from "../drafts/Improve.tsx";
import { FilesSection } from "../library/FilesSection.tsx";
import { ModelChip } from "../new-task/ModelChip.tsx";
import { AgentProfileDialog } from "../office/AgentProfile.tsx";
import { SaveTemplateDialog } from "../profiles/SaveTemplateDialog.tsx";
import { AccountChip } from "../profiles/SettingsChips.tsx";
import { TemplatePicker } from "../profiles/TemplatePicker.tsx";
import { EffortSelect } from "./EffortSelect.tsx";
import styles from "./TeamPeople.module.css";
import { baseRole, blankPerson, type PersonForm } from "./team-form.ts";

type Opened = "template" | "save" | "profile" | undefined;

// The AI choices a template fills in; its notes go into the instructions box.
function fromTemplate(person: PersonForm, template: ProfileRecord): PersonForm {
  const { instructions, autonomy: _, ...settings } = template.settings;
  return {
    ...person,
    role: template.name,
    purpose: template.role,
    instructions: instructions ?? "",
    settings,
    profileId: template.id,
    modelGuessed: false,
  };
}

interface PersonDialogProps {
  person: PersonForm;
  isNew: boolean;
  isLead: boolean;
  colour: AgentColour;
  // The team's groups, offered as the group is typed.
  groups: readonly string[];
  departmentId?: string | undefined;
  workspaceId?: string | undefined;
  onSave: (person: PersonForm) => void;
  onRemove: () => void;
  onDuplicate: (copy: PersonForm) => void;
  onClose: () => void;
}

// One person, one field per row; nothing changes on the team until Save (D-158).
export function PersonDialog({
  person,
  isNew,
  isLead,
  colour,
  groups,
  departmentId,
  workspaceId,
  onSave,
  onRemove,
  onDuplicate,
  onClose,
}: PersonDialogProps) {
  const agent = useApp((state) =>
    person.agentId === undefined ? undefined : state.agents[person.agentId],
  );
  const [edit, setEdit] = useState(person);
  const [opened, setOpened] = useState<Opened>();
  const id = useId();
  const change = (next: Partial<PersonForm>) => setEdit({ ...edit, ...next });
  const improve = useImprove({
    kind: "instructions",
    value: edit.instructions,
    onChange: (instructions) => change({ instructions }),
    context: `Instructions for ${isLead ? "the lead" : `a ${edit.role.trim() || "team member"}`}${edit.purpose.trim() ? `, who ${edit.purpose.trim()}` : ""}`,
  });
  const title = edit.role.trim() || (isLead ? "Lead" : isNew ? "New person" : "New member");
  const close = (open: boolean) => {
    if (!open) setOpened(undefined);
  };

  return (
    <Dialog.Root open onOpenChange={(open) => (open ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialog.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <form
            className={styles.dialogForm}
            onSubmit={(event) => {
              event.preventDefault();
              // A portal still passes the event to the page's own form, which saves the department.
              event.stopPropagation();
              onSave(edit);
            }}
          >
            <header className={styles.dialogHead}>
              <Avatar name={title} colour={colour} size={32} />
              <Dialog.Title className={styles.dialogTitle}>{title}</Dialog.Title>
              <MoreMenu
                label={`More for ${title}`}
                menu={() => ({
                  actions: [
                    ...(agent === undefined
                      ? []
                      : [
                          {
                            label: "Open full profile",
                            icon: IdCard,
                            run: () => setOpened("profile"),
                          },
                        ]),
                    {
                      label: "Start from template",
                      icon: SwatchBook,
                      run: () => setOpened("template"),
                    },
                    { label: "Save as template", icon: BookmarkPlus, run: () => setOpened("save") },
                    ...(isLead || isNew
                      ? []
                      : [
                          {
                            label: "Duplicate",
                            icon: Copy,
                            run: () =>
                              onDuplicate({
                                ...blankPerson(edit.settings, baseRole(edit.role), edit.purpose),
                                instructions: edit.instructions,
                                ...(edit.group === undefined ? {} : { group: edit.group }),
                              }),
                          },
                        ]),
                  ],
                })}
              />
              <Dialog.Close asChild>
                <button type="button" className={styles.iconButton} aria-label="Close">
                  <X size={18} aria-hidden />
                </button>
              </Dialog.Close>
            </header>

            <div className={styles.dialogBody}>
              {edit.agentId === undefined ? (
                <div className={form.field}>
                  <label className={form.label} htmlFor={`${id}-name`}>
                    Name
                  </label>
                  <input
                    id={`${id}-name`}
                    className={form.input}
                    value={edit.name ?? ""}
                    maxLength={40}
                    placeholder={
                      isLead
                        ? "For example: Studio Lead"
                        : edit.role.trim() || "For example: Copywriter"
                    }
                    onChange={(event) => change({ name: event.target.value })}
                  />
                </div>
              ) : null}
              <div className={form.field}>
                <label className={form.label} htmlFor={`${id}-role`}>
                  Role
                </label>
                <input
                  id={`${id}-role`}
                  className={form.input}
                  value={edit.role}
                  placeholder={isLead ? "Lead" : "For example: Copywriter"}
                  onChange={(event) => change({ role: event.target.value })}
                />
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${id}-does`}>
                  What they do
                </label>
                <p className={form.hint} id={`${id}-does-hint`}>
                  {isLead
                    ? "Shown on cards. The chief reads it when it plans."
                    : "The lead reads this to decide what to give them."}
                </p>
                <textarea
                  id={`${id}-does`}
                  className={`${form.input} ${styles.does}`}
                  aria-describedby={`${id}-does-hint`}
                  value={edit.purpose}
                  onChange={(event) => change({ purpose: event.target.value })}
                />
              </div>
              {isLead ? null : (
                <div className={form.field}>
                  <label className={form.label} htmlFor={`${id}-group`}>
                    Group
                  </label>
                  <input
                    id={`${id}-group`}
                    className={form.input}
                    list={`${id}-groups`}
                    value={edit.group ?? ""}
                    placeholder="No group"
                    onChange={(event) => change({ group: event.target.value })}
                  />
                  <datalist id={`${id}-groups`}>
                    {groups.map((group) => (
                      <option key={group} value={group} />
                    ))}
                  </datalist>
                </div>
              )}
              <div className={form.field}>
                <span className={form.label} id={`${id}-model`}>
                  Model
                </span>
                <ModelChip
                  value={edit.settings}
                  recent={[]}
                  triggerClassName={styles.select}
                  showEffort={false}
                  onChange={(settings) => change({ settings, modelGuessed: false })}
                />
                <AccountChip value={edit.settings} onChange={(settings) => change({ settings })} />
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${id}-effort`}>
                  Effort
                </label>
                <EffortSelect
                  id={`${id}-effort`}
                  value={edit.settings}
                  className={styles.select}
                  onChange={(effort) => {
                    const { effort: _, ...rest } = edit.settings;
                    change({ settings: effort === undefined ? rest : { ...rest, effort } });
                  }}
                />
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${id}-instructions`}>
                  Instructions
                </label>
                <p className={form.hint} id={`${id}-instructions-hint`}>
                  {isLead
                    ? "How to split the work and what to check before handing it back. Read before every task."
                    : "How they work and what they hand back. Read before every task."}
                </p>
                <ImproveField improve={improve}>
                  <MarkdownField
                    id={`${id}-instructions`}
                    label="Instructions"
                    className={`${form.input} ${styles.instructions}`}
                    aria-describedby={`${id}-instructions-hint`}
                    value={edit.instructions}
                    onChange={(instructions) => change({ instructions })}
                  />
                </ImproveField>
                <ImprovePanel improve={improve} />
              </div>
              {workspaceId === undefined || departmentId === undefined ? null : agent ===
                undefined ? null : (
                <FilesSection
                  workspaceId={workspaceId}
                  holder={{ departmentId, agentId: agent.id }}
                  name={nameOf(agent)}
                />
              )}
            </div>

            <footer className={styles.dialogFoot}>
              {isLead || isNew ? null : (
                <Button variant="danger" className={styles.removeButton} onClick={onRemove}>
                  Remove from team
                </Button>
              )}
              <span className={styles.spacer} />
              <Dialog.Close asChild>
                <Button variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary">
                {isNew ? "Add" : "Save"}
              </Button>
            </footer>
          </form>

          <Dialog.Root open={opened === "template"} onOpenChange={close}>
            <Dialog.Portal>
              <Dialog.Overlay className={dialog.overlay} />
              <Dialog.Content className={dialog.content}>
                <Dialog.Title className={dialog.title}>Start from a template</Dialog.Title>
                <Dialog.Description className={dialog.description}>
                  Fills in the role, instructions and model.
                </Dialog.Description>
                <TemplatePicker
                  chosen={edit.profileId}
                  onPick={(template) => {
                    setOpened(undefined);
                    if (template !== undefined) setEdit(fromTemplate(edit, template));
                  }}
                />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          {opened === "save" ? (
            <SaveTemplateDialog
              open
              onOpenChange={close}
              source={{
                who: nameOf(agent) ?? (edit.role || "this team member"),
                name: edit.role,
                job: edit.purpose,
                colour,
                settings: {
                  ...edit.settings,
                  ...(edit.instructions.trim() === ""
                    ? {}
                    : { instructions: edit.instructions.trim() }),
                },
              }}
            />
          ) : null}
          {opened === "profile" && agent !== undefined ? (
            <AgentProfileDialog agent={agent} open onOpenChange={close} />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
