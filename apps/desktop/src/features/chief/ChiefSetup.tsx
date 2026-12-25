import {
  type AgentSettings,
  displayNameSchema,
  type RoleSettings,
  shownName,
} from "@office-town/contract";
import { ArrowRight, Cpu, ListChecks, Plus } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { clearDrafts, SETTINGS_SHAPE, shaped, useDraft } from "../../store/drafts.ts";
import { keepAgent } from "../../store/live.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { Count } from "../../ui/Count.tsx";
import { DraftNote } from "../../ui/DraftNote.tsx";
import form from "../../ui/Form.module.css";
import page from "../../ui/Page.module.css";
import { PointsField } from "../../ui/PointsField.tsx";
import { pointsOf } from "../../ui/points.ts";
import { StepRail } from "../../ui/StepRail.tsx";
import steps from "../../ui/Steps.module.css";
import facts from "../departments/NewDepartment.module.css";
import { Fact, RulesCount } from "../departments/ReviewFacts.tsx";
import { DraftBox, type DraftRequest, type DraftResult } from "../drafts/DraftBox.tsx";
import { fieldChanges } from "../drafts/field-changes.ts";
import { ImproveButton, ImprovePanel, useImprove } from "../drafts/Improve.tsx";
import { NoProvider, useNoProvider } from "../new-task/NoProvider.tsx";
import { ModelField } from "../profiles/AgentFields.tsx";
import { ModelTag } from "../profiles/ModelTag.tsx";
import styles from "./Chief.module.css";
import { CHIEF_COLOUR, ChiefPicture } from "./ChiefPicture.tsx";
import { DepartmentList, useMoreDepartments } from "./DepartmentList.tsx";

const STEPS = ["Describe", "Name and model", "Planning rules", "Review"] as const;
const MODEL_STEP = 1;
const RULES_STEP = 2;

const SUGGESTED_RULES = [
  "Prefer free models when you set up a new department.",
  "Keep each plan to 4 parts or fewer.",
  "Ask me before creating a new department.",
  "Say in one line why each department gets its part.",
];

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
  const more = useMoreDepartments();
  const noProvider = useNoProvider(undefined);
  const editing = chief !== undefined;
  const scope = `chief.${chief?.id ?? "new"}`;
  // A chief that exists opens on what it is now; describing a change is one step back.
  const [step, setStep] = useDraft(`${scope}.step`, editing ? MODEL_STEP : 0);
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
    // The first draft opens the review; later changes stay here, beside what they changed.
    if (!drafted && !editing) setStep(STEPS.length - 1);
    return { ...reply, value };
  };

  const go = (next: number) => {
    setStep(next);
    setReached(Math.max(reached, next));
  };

  const points = pointsOf(rules);
  const suggested = SUGGESTED_RULES.filter((rule) => !points.includes(rule));
  const { instructions: _rules, autonomy, ...model } = draft;
  const chooseModel = (next: RoleSettings) =>
    setDraft({
      ...next,
      ...(autonomy === undefined ? {} : { autonomy }),
      ...(draft.instructions === undefined ? {} : { instructions: draft.instructions }),
    });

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

      <div className={`${steps.setupBody} ${steps.wide}`}>
        <div className={`${page.main} ${steps.column}`}>
          <header className={page.header}>
            <h2 className={page.title}>
              {step === 0
                ? editing
                  ? "Describe a change"
                  : "Describe the chief you need"
                : step === MODEL_STEP
                  ? "Name and model"
                  : step === RULES_STEP
                    ? "Planning rules"
                    : editing
                      ? "Review"
                      : "Review and add"}
            </h2>
            <p className={page.lead}>
              {step === 0
                ? "The chief splits a big goal into parts and gives each part to a department. You approve the plan before any work starts."
                : step === MODEL_STEP
                  ? "The chief only plans, so a small or free model is usually enough."
                  : step === RULES_STEP
                    ? `Optional rules ${chiefName || "the chief"} follows when it plans. Departments don't see them.`
                    : "The chief can read department files but not change them. It asks you before anything else."}
            </p>
          </header>

          {step === 0 ? (
            <>
              {noProvider ? <NoProvider /> : null}
              <DraftBox
                name={`${scope}.box`}
                label={editing ? "Describe a change to your chief" : "Describe your chief"}
                placeholder="For example: Call it Atlas. Use Opus 5.5. Keep plans short, prefer free models for routine work, and never create a new department without asking me."
                changePlaceholder="Describe a change, for example: keep every plan to 3 parts"
                action="Draft chief"
                drafted={drafted || editing}
                progressTitle={editing ? "Changing your chief" : "Drafting your chief"}
                run={describe}
                current={shown}
                restore={show}
                {...(editing ? { updateLabel: "Apply", startLabel: "As saved" } : {})}
                compare={(before, after) =>
                  fieldChanges(before, after, [
                    ["name", (one) => one.name],
                    ["model", (one) => `${one.settings.harness} ${one.settings.model ?? ""}`],
                    ["effort", (one) => one.settings.effort ?? ""],
                    ["planning rules", (one) => one.settings.instructions ?? ""],
                  ])
                }
              />
            </>
          ) : null}

          {step === MODEL_STEP ? (
            <>
              <div className={form.field}>
                <label htmlFor="chief-name" className={form.label}>
                  Name
                </label>
                <input
                  id="chief-name"
                  className={form.input}
                  value={name}
                  maxLength={40}
                  placeholder="For example: Atlas"
                  onChange={(change) => setName(change.target.value)}
                />
              </div>
              <ModelField value={model} onChange={chooseModel} />
            </>
          ) : null}

          {step === RULES_STEP ? (
            <>
              <div className={form.field}>
                <span className={form.label}>Rules</span>
                <PointsField
                  label="Planning rules"
                  value={rules}
                  placeholder="For example: the Backend department always goes before Frontend."
                  addLabel="Add a rule"
                  onChange={(instructions) => setDraft({ ...draft, instructions })}
                  actions={<ImproveButton improve={improve} />}
                />
                <ImprovePanel improve={improve} />
              </div>
              {suggested.length === 0 ? null : (
                <div className={form.field}>
                  <span className={form.label}>Suggested rules</span>
                  <ul className={styles.suggestions}>
                    {suggested.map((rule) => (
                      <li key={rule} className={styles.suggestionRow}>
                        <button
                          type="button"
                          className={styles.suggestion}
                          onClick={() =>
                            setDraft({ ...draft, instructions: [...points, rule].join("\n") })
                          }
                        >
                          <Plus size={15} aria-hidden />
                          {rule}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : null}

          {step === STEPS.length - 1 ? (
            <>
              <section className={`${page.panel} ${styles.review}`} aria-label={chiefName}>
                <div className={styles.reviewHead}>
                  <Avatar name={chiefName} colour={chief?.colour ?? CHIEF_COLOUR} size={40} />
                  <div className={styles.reviewText}>
                    <strong>{chiefName || "No name yet"}</strong>
                    {chiefName === "Chief" ? null : <span className={page.hint}>Chief</span>}
                  </div>
                </div>
                <div className={facts.facts}>
                  <Fact icon={Cpu} label="Model" action="Change" onEdit={() => go(MODEL_STEP)}>
                    <ModelTag settings={draft} />
                  </Fact>
                  <Fact
                    icon={ListChecks}
                    label="Planning rules"
                    action={points.length === 0 ? "Add" : "Edit"}
                    onEdit={() => go(RULES_STEP)}
                  >
                    <RulesCount rules={rules} />
                  </Fact>
                </div>
              </section>
              <section className={page.section} aria-labelledby="chief-departments">
                <h3 id="chief-departments" className={page.sectionTitle}>
                  Departments it can use
                  {departments === 0 ? null : <Count value={departments} />}
                </h3>
                <DepartmentList still />
                <span className={page.hint}>
                  {departments === 0
                    ? "None yet. A plan can add a new department."
                    : more === 0
                      ? "All your departments, and any you add later."
                      : `And ${more} more, with any you add later.`}
                </span>
              </section>
            </>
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
                {editing ? "Save changes" : "Add chief"}
              </Button>
            ) : null}
            {last ? null : step === 0 && !drafted && !editing ? (
              <Button variant="ghost" onClick={() => go(MODEL_STEP)}>
                Build it manually
              </Button>
            ) : (
              <Button
                variant={editing ? "secondary" : "primary"}
                onClick={() => go(step + 1)}
                disabled={step === MODEL_STEP && !validName}
              >
                {step === 0 && drafted ? "Review and edit" : "Continue"}
                <ArrowRight size={15} aria-hidden />
              </Button>
            )}
            {validName ? null : <span className={page.hint}>Give your chief a name.</span>}
          </div>

          {step === 0 && !drafted && !editing ? (
            <section className={page.section} aria-labelledby="chief-works">
              <h3 id="chief-works" className={page.sectionTitle}>
                How a chief works
              </h3>
              <ChiefPicture />
            </section>
          ) : null}
        </div>
      </div>
    </section>
  );
}
