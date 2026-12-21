import { type AgentSettings, displayNameSchema, shownName } from "@office-town/contract";
import { ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { clearDrafts, SETTINGS_SHAPE, shaped, useDraft } from "../../store/drafts.ts";
import { keepAgent } from "../../store/live.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { DraftNote } from "../../ui/DraftNote.tsx";
import form from "../../ui/Form.module.css";
import page from "../../ui/Page.module.css";
import { PointsField } from "../../ui/PointsField.tsx";
import { StepRail } from "../../ui/StepRail.tsx";
import steps from "../../ui/Steps.module.css";
import { DraftBox, type DraftRequest, type DraftResult } from "../drafts/DraftBox.tsx";
import { fieldChanges } from "../drafts/field-changes.ts";
import { ImproveButton, ImprovePanel, useImprove } from "../drafts/Improve.tsx";
import { ModelTag } from "../profiles/ModelTag.tsx";
import { SettingsChips } from "../profiles/SettingsChips.tsx";
import styles from "./Chief.module.css";
import { DepartmentList } from "./DepartmentList.tsx";

const STEPS = ["Name", "Model", "Planning rules", "Departments"] as const;

const SUGGESTED_RULES = [
  "Prefer free models when you set up a new department.",
  "Keep each plan to 4 parts or fewer.",
  "Ask me before creating a new department.",
  "Say in one line why each department gets its part.",
];

function Diagram() {
  return (
    <div className={styles.diagram} aria-hidden>
      <span className={styles.node}>You</span>
      <ArrowRight size={16} />
      <span className={`${styles.node} ${styles.nodeChief}`}>Chief</span>
      <ArrowRight size={16} />
      <span className={styles.stack}>
        <span className={styles.node}>Department</span>
        <span className={styles.node}>Department</span>
      </span>
    </div>
  );
}

// What a version of the drafted chief holds.
interface ChiefVersion {
  name: string;
  settings: AgentSettings;
}

export function ChiefSetup() {
  const chief = useApp((state) =>
    state.chiefId === undefined ? undefined : state.agents[state.chiefId],
  );
  const harnesses = useApp((state) => state.harnesses);
  const departments = useApp((state) => Object.keys(state.departments).length);
  const editing = chief !== undefined;
  const scope = `chief.${chief?.id ?? "new"}`;
  const [step, setStep] = useDraft(`${scope}.step`, 0);
  const [reached, setReached] = useDraft(`${scope}.reached`, editing ? STEPS.length - 1 : 0);
  const [name, setName] = useDraft(
    `${scope}.name`,
    chief === undefined ? "Chief" : shownName(chief),
  );
  const [draft, setDraft] = useDraft<AgentSettings>(
    `${scope}.settings`,
    () =>
      chief?.settings ?? {
        harness: harnesses[0]?.harness ?? "claude",
        environment: { kind: "native" },
      },
    shaped(SETTINGS_SHAPE),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const chiefName = name.trim();
  const validName = displayNameSchema.safeParse(chiefName).success;
  const rules = draft.instructions ?? "";
  const improve = useImprove({
    kind: "rules",
    value: rules,
    onChange: (instructions) => setDraft({ ...draft, instructions }),
    context: "The chief's planning rules, for splitting a goal across departments",
  });
  const last = step === STEPS.length - 1;
  const [describing, setDescribing] = useDraft(`${scope}.describing`, !editing);
  const [drafted, setDrafted] = useDraft(`${scope}.drafted`, false);

  const shown: ChiefVersion | undefined =
    drafted || editing ? { name, settings: draft } : undefined;
  const show = (version: ChiefVersion) => {
    setName(version.name);
    setDraft(version.settings);
  };

  const describe = async ({
    notes,
    applied,
    drafter,
    draftId,
  }: DraftRequest<ChiefVersion>): Promise<DraftResult<ChiefVersion>> => {
    const { instructions: _, autonomy: __, ...settings } = draft;
    const reply = await api.draftChief({
      notes,
      applied,
      drafter,
      draftId,
      ...(drafted || editing ? { current: { name, rules, settings } } : {}),
    });
    if (reply.chief === undefined) return reply;
    const value = {
      name: reply.chief.name,
      settings: { ...reply.chief.settings, instructions: reply.chief.rules },
    };
    show(value);
    setDrafted(true);
    setReached(STEPS.length - 1);
    return { ...reply, value };
  };

  const go = (next: number) => {
    setStep(next);
    setReached(Math.max(reached, next));
  };

  const toggleRule = (rule: string) => {
    const lines = rules.split("\n").filter((line) => line.trim() !== "");
    const next = lines.includes(rule) ? lines.filter((line) => line !== rule) : [...lines, rule];
    setDraft({ ...draft, instructions: next.join("\n") });
  };

  const save = async () => {
    if (!validName || saving) return;
    setSaving(true);
    setError(undefined);
    const { instructions, ...rest } = draft;
    const trimmed = instructions?.trim();
    try {
      let saved = await api.saveChief(trimmed ? { ...rest, instructions: trimmed } : rest);
      if (shownName(saved) !== chiefName)
        saved = await api.renameAgent(saved.id, { displayName: chiefName });
      keepAgent(saved);
      clearDrafts(scope);
      useApp.setState({ chiefId: saved.id });
      navigate({ name: "chief" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setSaving(false);
    }
  };

  return (
    <section className={steps.setup} aria-label={editing ? "Chief settings" : "Add a chief"}>
      <StepRail
        back={{
          label: editing ? "Back to your chief" : "Back to Home",
          onClick: () => navigate(editing ? { name: "chief" } : { name: "home" }),
        }}
        title={editing ? "Chief settings" : "Add a chief"}
        note={<DraftNote scope={scope} editing={editing} />}
        steps={STEPS}
        step={step}
        reached={reached}
        allDone={editing}
        onGo={go}
      />

      <div className={steps.setupBody}>
        <div className={page.main}>
          <header className={page.header}>
            {step === 0 ? (
              <>
                <h2 className={page.title}>
                  {describing ? "Describe your chief" : "Name your chief"}
                </h2>
                <p className={page.lead}>
                  The chief splits a big goal into parts and gives each part to a department. You
                  approve the plan before any work starts.
                </p>
              </>
            ) : step === 1 ? (
              <>
                <h2 className={page.title}>Choose a model for {chiefName}</h2>
                <p className={page.lead}>
                  The chief only plans, so a small or free model is usually enough.
                </p>
              </>
            ) : step === 2 ? (
              <>
                <h2 className={page.title}>Planning rules</h2>
                <p className={page.lead}>
                  Optional rules {chiefName} follows when it plans. Departments don't see them.
                </p>
              </>
            ) : (
              <>
                <h2 className={page.title}>Departments</h2>
                <p className={page.lead}>
                  {chiefName} gives work to these departments. A plan can also add a new department.
                </p>
              </>
            )}
          </header>

          {step === 0 ? (
            <div className={page.row}>
              <button
                type="button"
                className={form.chip}
                aria-pressed={describing}
                onClick={() => setDescribing(true)}
              >
                Describe it
              </button>
              <button
                type="button"
                className={form.chip}
                aria-pressed={!describing}
                onClick={() => setDescribing(false)}
              >
                Build it manually
              </button>
            </div>
          ) : null}

          {step === 0 && describing ? (
            <DraftBox
              name={`${scope}.box`}
              label="Describe your chief"
              placeholder="For example: Call it Atlas. Use Opus 5.5. Keep plans short, prefer free models for routine work, and never create a new department without asking me."
              action="Draft chief"
              drafted={drafted}
              progressTitle="Drafting your chief"
              run={describe}
              current={shown}
              restore={show}
              compare={(before, after) =>
                fieldChanges(before, after, [
                  ["name", (one) => one.name],
                  ["model", (one) => `${one.settings.harness} ${one.settings.model ?? ""}`],
                  ["effort", (one) => one.settings.effort ?? ""],
                  ["planning rules", (one) => one.settings.instructions ?? ""],
                ])
              }
            />
          ) : null}

          {step === 0 && !describing ? (
            <>
              <Diagram />
              <section className={page.section}>
                <label htmlFor="chief-name" className={page.sectionTitle}>
                  Name
                </label>
                <input
                  id="chief-name"
                  className={page.input}
                  value={name}
                  maxLength={40}
                  onChange={(change) => setName(change.target.value)}
                  // biome-ignore lint/a11y/noAutofocus: the step's one field
                  autoFocus
                />
                {validName ? null : <span className={page.hint}>Give your chief a name.</span>}
              </section>
            </>
          ) : null}

          {step === 1 ? (
            <section className={page.section}>
              <h3 className={page.sectionTitle}>Provider and model</h3>
              <div className={styles.chips}>
                <SettingsChips
                  value={{
                    harness: draft.harness,
                    environment: draft.environment,
                    ...(draft.model === undefined ? {} : { model: draft.model }),
                    ...(draft.effort === undefined ? {} : { effort: draft.effort }),
                  }}
                  onChange={(next) => {
                    const { harness, environment, model, effort, ...others } = draft;
                    setDraft({ ...others, ...next });
                  }}
                />
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className={page.section}>
              <div className={styles.suggestions}>
                {SUGGESTED_RULES.map((rule) => {
                  const on = rules.split("\n").includes(rule);
                  return (
                    <button
                      key={rule}
                      type="button"
                      className={styles.suggestion}
                      aria-pressed={on}
                      onClick={() => toggleRule(rule)}
                    >
                      {on ? <Check size={13} aria-hidden /> : "+"} {rule}
                    </button>
                  );
                })}
              </div>
              <PointsField
                label="Planning rules"
                value={rules}
                placeholder="For example: the Backend department always goes before Frontend."
                addLabel="Add a rule"
                onChange={(instructions) => setDraft({ ...draft, instructions })}
                actions={<ImproveButton improve={improve} />}
              />
              <ImprovePanel improve={improve} />
            </section>
          ) : null}

          {step === 3 ? (
            <section className={page.section}>
              <DepartmentList />
              {departments === 0 ? (
                <span className={page.hint}>
                  No departments yet. You can build one after setup.
                </span>
              ) : null}
            </section>
          ) : null}

          {error === undefined ? null : (
            <p className={page.error} role="alert">
              {error}
            </p>
          )}
          <div className={page.row}>
            {step === 0 ? null : (
              <Button variant="ghost" onClick={() => go(step - 1)}>
                Back
              </Button>
            )}
            {last || editing ? (
              <Button variant="primary" onClick={save} disabled={!validName} busy={saving}>
                {editing ? "Save changes" : "Finish setup"}
              </Button>
            ) : null}
            {/* While describing, the box's Draft chief is the one way on until it drafts. */}
            {last || (step === 0 && describing && !drafted && !editing) ? null : (
              <Button
                variant={editing ? "secondary" : "primary"}
                onClick={() => go(step + 1)}
                disabled={step === 0 && !validName}
              >
                Continue
                <ArrowRight size={15} aria-hidden />
              </Button>
            )}
          </div>
        </div>

        <aside className={page.aside}>
          <div className={`${page.panel} ${styles.preview}`}>
            <Avatar name={chiefName} colour={chief?.colour ?? "#4F5D75"} size={64} />
            <div className={styles.previewName}>
              <strong>{validName ? chiefName : "…"}</strong>
              <span className={page.hint}>Your chief</span>
            </div>
            <dl className={styles.previewFacts}>
              <dt>Model</dt>
              <dd>
                <ModelTag settings={draft} />
              </dd>
              <dt>Planning rules</dt>
              <dd>
                {rules.trim() === ""
                  ? "None yet"
                  : `${rules.split("\n").filter((line) => line.trim() !== "").length} set`}
              </dd>
              <dt>Departments</dt>
              <dd>{departments}</dd>
            </dl>
          </div>
          <p className={page.hint}>
            The chief can read department files but not change them. It asks you before anything
            else.
          </p>
        </aside>
      </div>
    </section>
  );
}
