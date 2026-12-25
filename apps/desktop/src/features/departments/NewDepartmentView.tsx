import type { Autonomy, RoleSettings } from "@office-town/contract";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { clearDrafts, ignoreDraft, readDraft, useDraft } from "../../store/drafts.ts";
import { defaultWorkspace, useWorkspaces } from "../../store/workspaces.ts";
import { AutonomyChoice } from "../../ui/AutonomyChoice.tsx";
import { AUTONOMY } from "../../ui/autonomy.ts";
import { Button } from "../../ui/Button.tsx";
import { useBypassGate } from "../../ui/BypassDialog.tsx";
import { DraftNote } from "../../ui/DraftNote.tsx";
import form from "../../ui/Form.module.css";
import page from "../../ui/Page.module.css";
import { PointsField } from "../../ui/PointsField.tsx";
import { pointsOf } from "../../ui/points.ts";
import { StepRail } from "../../ui/StepRail.tsx";
import steps from "../../ui/Steps.module.css";
import { DraftBox, type DraftRequest, type DraftResult } from "../drafts/DraftBox.tsx";
import { NoProvider, useNoProvider } from "../new-task/NoProvider.tsx";
import { selectRoom } from "../office/office-state.ts";
import { useModelNames } from "../profiles/model-line.ts";
import { useReadyHarnesses } from "../ready-made/models.ts";
import { ReadyCards } from "../ready-made/ReadyCards.tsx";
import { createFromForm, readyForm } from "../ready-made/ready-form.ts";
import { READY_TEAMS } from "../ready-made/teams.ts";
import { defaultLevel } from "../task/task-options.ts";
import { DepartmentTiles } from "./DepartmentTiles.tsx";
import { DepartmentWorkspaces } from "./DepartmentWorkspaces.tsx";
import styles from "./NewDepartment.module.css";
import { OutlineList } from "./OutlineList.tsx";
import { ReviewFacts } from "./ReviewFacts.tsx";
import { TeamCard } from "./TeamCard.tsx";
import { TeamPeople } from "./TeamPeople.tsx";
import { draftChanges } from "./team-changes.ts";
import {
  blankDepartment,
  type DepartmentForm,
  departmentColour,
  draftOfForm,
  formOfDraft,
  keptDepartments,
  missingIn,
} from "./team-form.ts";
import { peopleLine } from "./team-line.ts";

const STEPS = ["Describe", "Team", "Workspaces", "Rules and permissions", "Review"] as const;
const WORKSPACES_STEP = 2;
const RULES_STEP = 3;
const DRAFT = "new-department";
const DRAFT_BOX = `${DRAFT}.box`;
const keptId = (saved: unknown) => (typeof saved === "string" ? saved : undefined);
// Sent by Continue on the outline; every other request of a new team may stop at it (D-157).
const WRITE_INSTRUCTIONS = "Write everyone's instructions now.";

// Departments from the user's words, a ready-made team or built manually; nothing is saved until
// Create, and what is entered is kept until then, one draft at a time.
// Such as "10 people in 4 groups."
function outlineLine(forms: readonly DepartmentForm[]): string {
  const people = forms.reduce((sum, one) => sum + one.members.length + 1, 0);
  const groups = new Set(
    forms.flatMap((one) => one.members.flatMap((member) => member.group?.trim() || [])),
  ).size;
  const who = people === 1 ? "1 person" : `${people} people`;
  if (groups === 0) return `${who}.`;
  return `${who} in ${groups === 1 ? "1 group" : `${groups} groups`}.`;
}

export function NewDepartmentView({ describe, byHand }: { describe?: string; byHand: boolean }) {
  const harnesses = useApp((state) => state.harnesses);
  const workspaces = useWorkspaces() ?? [];
  const defaults: RoleSettings = {
    harness: harnesses[0]?.harness ?? "claude",
    environment: { kind: "native" },
  };
  const [forms, setForms] = useDraft<DepartmentForm[]>(
    `${DRAFT}.forms`,
    () => [blankDepartment(defaults)],
    keptDepartments,
  );
  const [at, setAt] = useDraft(`${DRAFT}.at`, 0);
  // A new description opens the Describe step, where it is drafted, wherever the draft was left.
  const [handedOver] = useState(
    () => describe !== undefined && describe !== readDraft(`${DRAFT_BOX}.handed`),
  );
  const [step, setStep] = useDraft<number>(
    `${DRAFT}.step`,
    byHand ? 1 : 0,
    handedOver ? ignoreDraft : undefined,
  );
  const [reached, setReached] = useDraft<number>(`${DRAFT}.reached`, byHand ? 1 : 0);
  const [drafted, setDrafted] = useDraft(`${DRAFT}.drafted`, false);
  // The draft stopped after groups and roles, for the user to check (D-157).
  const [outline, setOutline] = useDraft(`${DRAFT}.outline`, false);
  // The ready-made team the forms were filled from, until the user drafts from words instead.
  const [readyMade, setReadyMade] = useDraft<string | undefined>(
    `${DRAFT}.readyMade`,
    undefined,
    keptId,
  );
  const [picking, setPicking] = useState<string>();
  const ready = useReadyHarnesses();
  const noProvider = useNoProvider(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const current = forms[at] ?? forms[0];
  const departments = useApp((state) => state.departments);
  const existingNames = Object.values(departments).map((one) => one.name);
  // With none picked it works in Scratch, unless it works on the user's own code. A kept draft can
  // name a workspace removed since.
  const chosenOf = (one: DepartmentForm) => {
    const chosen = one.workspaceIds.filter((id) => workspaces.some((known) => known.id === id));
    const scratch = one.needsProject ? undefined : defaultWorkspace(workspaces, undefined);
    return chosen.length > 0 || scratch === undefined ? chosen : [scratch.id];
  };
  const nameOf = (one: DepartmentForm | undefined, index: number) =>
    one?.name.trim() || `Department ${index + 1}`;
  const change = (next: Partial<DepartmentForm>) =>
    setForms(forms.map((one, index) => (index === at ? { ...one, ...next } : one)));
  const setAutonomy = (autonomy: Autonomy) => change({ autonomy });
  const gate = useBypassGate(
    current?.autonomy ?? defaultLevel(),
    setAutonomy,
    current?.name.trim() || "the department",
  );
  const unplaced = forms.findIndex((one) => chosenOf(one).length === 0);
  const nowhere =
    unplaced === -1
      ? undefined
      : forms[unplaced]?.needsProject
        ? `Choose the project folder ${nameOf(forms[unplaced], unplaced)} works in.`
        : `Choose where ${nameOf(forms[unplaced], unplaced)} works.`;
  const missing =
    forms
      .map((one, index) =>
        missingIn(one, [
          ...existingNames,
          ...forms.filter((_, other) => other !== index).map((other) => other.name),
        ]),
      )
      .find((reason) => reason !== undefined) ?? nowhere;

  // Nothing past Workspaces opens while a department has nowhere to work.
  const open = nowhere === undefined ? reached : Math.min(reached, WORKSPACES_STEP);
  const go = (next: number) => {
    if (nowhere !== undefined && next > WORKSPACES_STEP) return;
    setStep(next);
    setReached(Math.max(reached, next));
  };

  const modelOf = useModelNames(forms.flatMap((one) => [one.lead, ...one.members]));
  const draft = async ({
    notes,
    applied,
    drafter,
    draftId,
    previous,
  }: DraftRequest<DepartmentForm[]>): Promise<DraftResult<DepartmentForm[]>> => {
    const reply = await api.draftDepartments({
      notes,
      applied,
      drafter,
      draftId,
      outline: (!drafted || outline) && notes.at(-1) !== WRITE_INSTRUCTIONS,
      ...(drafted ? { current: forms.map(draftOfForm) } : {}),
      ...(previous === undefined ? {} : { previous: previous.map(draftOfForm) }),
    });
    if (reply.departments.length === 0) return reply;
    const next = reply.departments.map((one, index) => formOfDraft(one, forms[index]));
    const first = !drafted;
    setForms(next);
    setAt(0);
    setDrafted(true);
    setOutline(reply.outline === true);
    setReadyMade(undefined);
    if (reply.outline !== true) {
      setReached(Math.max(reached, STEPS.length - 1));
      // The first full draft opens the team; later changes stay here, beside what they changed.
      if (first || outline) setStep(1);
    }
    return { ...reply, value: next };
  };

  const show = (value: DepartmentForm[]) => {
    setForms(value);
    setAt(0);
  };

  // One click fills every step and opens the team to look over; a code team still needs its folder.
  const pick = async (id: string) => {
    const team = READY_TEAMS.find((one) => one.id === id);
    if (team === undefined) return;
    setPicking(id);
    setForms([await readyForm(team, ready, defaults.harness, existingNames)]);
    setAt(0);
    setDrafted(true);
    setOutline(false);
    setReadyMade(id);
    setPicking(undefined);
    setReached(STEPS.length - 1);
    setStep(1);
  };

  const create = async () => {
    if (missing !== undefined || saving) return;
    setSaving(true);
    setError(undefined);
    const left = [...forms];
    let first: string | undefined;
    try {
      while (left.length > 0) {
        const one = left[0];
        if (one === undefined) break;
        const department = await createFromForm(one, chosenOf(one));
        first ??= department.id;
        left.shift();
      }
      clearDrafts(DRAFT);
      if (first !== undefined) selectRoom(first);
    } catch (failure) {
      // What was created stays created; only the rest is left to try again.
      setForms(left);
      setAt(0);
      setError(failure instanceof Error ? failure.message : String(failure));
      setSaving(false);
    }
  };

  if (current === undefined) return null;
  // The team card sits beside the steps that do not show the team themselves.
  const withCard = step === WORKSPACES_STEP || step === RULES_STEP;
  // A ready-made team stays one click away until the user builds one manually.
  const builtManually =
    !drafted &&
    (forms.length > 1 ||
      forms.some(
        (one) =>
          one.name.trim() !== "" ||
          one.purpose.trim() !== "" ||
          one.rules.trim() !== "" ||
          one.lead.instructions.trim() !== "" ||
          one.members.length > 0,
      ));
  // Describe with its ready-made teams, the team and the review use the whole width.
  const wide = step === 0 || step === 1 || step === STEPS.length - 1;
  const workspaceNames = (one: DepartmentForm) =>
    chosenOf(one).flatMap((id) => workspaces.find((known) => known.id === id)?.name ?? []);
  // What the open step sets, so the tiles show every department's answer at once.
  const detailOf = (one: DepartmentForm) => {
    if (step === WORKSPACES_STEP) {
      const [first, ...others] = workspaceNames(one);
      if (first === undefined) return { detail: "No folder yet", missing: true };
      return { detail: others.length === 0 ? first : `${first} and ${others.length} more` };
    }
    if (step === RULES_STEP) {
      const rules = pointsOf(one.rules).length;
      const count = rules === 0 ? "No rules" : rules === 1 ? "1 rule" : `${rules} rules`;
      return { detail: `${count}, ${AUTONOMY[one.autonomy].label}` };
    }
    return { detail: peopleLine(one.members.length + 1) };
  };
  const switcher =
    forms.length < 2 ? null : (
      <DepartmentTiles
        tiles={forms.map((one, index) => ({
          key: one.key,
          name: nameOf(one, index),
          colour: departmentColour(index),
          ...detailOf(one),
        }))}
        at={at}
        onChange={setAt}
      />
    );

  return (
    <section className={steps.setup} aria-label="New department">
      <StepRail
        back={{ label: "Back to Team", onClick: () => navigate({ name: "team" }) }}
        title="New department"
        note={<DraftNote scope={DRAFT} />}
        steps={STEPS}
        step={step}
        reached={open}
        onGo={go}
      />
      <div className={`${steps.setupBody} ${wide ? steps.wide : ""}`}>
        <div className={`${page.main} ${step <= 1 ? steps.column : ""}`}>
          <header className={page.header}>
            <h2 className={page.title}>
              {step === 0 && outline
                ? "Check the outline"
                : step === 0
                  ? "Describe the team you need"
                  : step === 1
                    ? "Who is on the team"
                    : step === WORKSPACES_STEP
                      ? `Where does ${current.name.trim() || "this department"} work?`
                      : step === RULES_STEP
                        ? "Rules and permissions"
                        : forms.length > 1
                          ? `Review ${forms.length} departments`
                          : "Review and create"}
            </h2>
            {step === STEPS.length - 1 ? null : (
              <p className={page.lead}>
                {step === 0 && outline
                  ? `${outlineLine(forms)} Continue to write their instructions, or ask for a change first.`
                  : step === 0
                    ? "Say who leads, who else is on the team and what each person does."
                    : step === 1
                      ? "The lead splits each task among the people below."
                      : step === WORKSPACES_STEP
                        ? "Choose the folders this team can edit. New tasks use the default. You can pick another when you start a task."
                        : step === RULES_STEP
                          ? "The rules every member follows, and what it may do without asking you."
                          : null}
              </p>
            )}
          </header>

          {step === 0 ? (
            <>
              {noProvider ? <NoProvider /> : null}
              {outline ? <OutlineList forms={forms} /> : null}
              <DraftBox
                name={DRAFT_BOX}
                label={outline ? "Ask for a change to the outline" : "Describe the team"}
                placeholder="For example: I need a team of 3 to build landing pages. A lead on Opus plans the work, a developer on a free model writes the code, and a reviewer checks it."
                action="Draft team"
                drafted={drafted}
                {...(outline
                  ? {
                      changePlaceholder: "Ask for a change, for example: merge the two researchers",
                      updateLabel: "Change",
                      next: {
                        label: "Continue",
                        note: WRITE_INSTRUCTIONS,
                        history: "Instructions written for everyone",
                      },
                    }
                  : {})}
                {...(describe === undefined ? {} : { initial: describe })}
                progressTitle="Drafting your team"
                run={draft}
                current={drafted ? forms : undefined}
                restore={show}
                compare={(before, after, reasons) => draftChanges(before, after, reasons, modelOf)}
              />
              {outline ? null : (
                <div className={page.row}>
                  {drafted ? (
                    <Button variant="primary" onClick={() => go(1)}>
                      Review and edit
                      <ArrowRight size={15} aria-hidden />
                    </Button>
                  ) : (
                    <Button variant="ghost" onClick={() => go(1)}>
                      Build it manually
                    </Button>
                  )}
                </div>
              )}
              {(drafted && readyMade === undefined) || builtManually ? null : (
                <ReadyCards
                  title="Or start from one of these team templates"
                  cards={READY_TEAMS.map((team) => ({
                    id: team.id,
                    name: team.name,
                    icon: team.icon,
                    colour: team.colour,
                    description: team.does,
                    facts: [
                      { label: "Team", text: team.who },
                      { label: "You get", text: team.youGet },
                    ],
                    ...(team.needsProject ? { needs: { text: "Needs a project folder" } } : {}),
                  }))}
                  picked={readyMade}
                  disabled={noProvider}
                  busy={picking}
                  onPick={(id) => void pick(id)}
                />
              )}
            </>
          ) : null}

          {step === 1 ? (
            <>
              {switcher}
              <div className={form.field}>
                <label className={form.label} htmlFor="department-name">
                  Name
                </label>
                <input
                  id="department-name"
                  className={form.input}
                  value={current.name}
                  placeholder="For example: Website"
                  onChange={(event) => change({ name: event.target.value })}
                />
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor="department-does">
                  What it does
                </label>
                <textarea
                  id="department-does"
                  className={`${form.input} ${styles.does}`}
                  value={current.purpose}
                  placeholder="The chief reads this when it plans"
                  onChange={(event) => change({ purpose: event.target.value })}
                />
              </div>
              <TeamPeople
                key={current.key}
                team={current}
                onChange={(team) => change(team)}
                defaults={current.lead.settings}
              />
            </>
          ) : null}

          {step === WORKSPACES_STEP ? (
            <>
              {switcher}
              <DepartmentWorkspaces
                value={chosenOf(current)}
                onChange={(workspaceIds) => change({ workspaceIds })}
                departmentName={current.name.trim() || "this department"}
              />
            </>
          ) : null}

          {step === RULES_STEP ? (
            <>
              {switcher}
              <div className={form.field}>
                <span className={form.label}>Team rules</span>
                <span className={form.hint}>Every member follows these, on every task.</span>
                <PointsField
                  key={current.key}
                  label="Team rules"
                  value={current.rules}
                  placeholder="For example: Use TypeScript"
                  addLabel="Add a rule"
                  onChange={(rules) => change({ rules })}
                />
              </div>
              <section className={page.section}>
                <h3 className={page.sectionTitle}>Permissions</h3>
                <AutonomyChoice
                  name="department-level"
                  value={current.autonomy}
                  onChoose={gate.choose}
                />
              </section>
            </>
          ) : null}

          {step === STEPS.length - 1 ? (
            <div className={styles.drafts}>
              {forms.map((one, index) => {
                const edit = (to: number) => () => {
                  setAt(index);
                  go(to);
                };
                return (
                  <TeamCard
                    key={one.key}
                    form={one}
                    colour={departmentColour(index)}
                    chart
                    footer={
                      <ReviewFacts
                        form={one}
                        workspaceNames={workspaceNames(one)}
                        onWorkspaces={edit(WORKSPACES_STEP)}
                        onRules={edit(RULES_STEP)}
                      />
                    }
                  />
                );
              })}
            </div>
          ) : null}

          {error === undefined ? null : (
            <p className={page.error} role="alert">
              {error}
            </p>
          )}
          {step === 0 ? null : (
            <div className={page.row}>
              <Button variant="ghost" onClick={() => go(step - 1)}>
                Back
              </Button>
              {step < STEPS.length - 1 ? (
                <Button
                  variant="primary"
                  onClick={() => go(step + 1)}
                  disabled={step === WORKSPACES_STEP && nowhere !== undefined}
                >
                  Continue
                  <ArrowRight size={15} aria-hidden />
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={create}
                  disabled={missing !== undefined}
                  busy={saving}
                >
                  {forms.length > 1
                    ? `Create ${forms.length} departments`
                    : `Create ${current.name.trim() || "department"}`}
                </Button>
              )}
              {step === STEPS.length - 1 && missing !== undefined ? (
                <span className={page.hint}>{missing}</span>
              ) : step === WORKSPACES_STEP && nowhere !== undefined ? (
                <span className={page.hint}>{nowhere}</span>
              ) : null}
            </div>
          )}
        </div>

        {withCard ? (
          <aside className={page.aside}>
            <TeamCard form={current} colour={departmentColour(at)} />
          </aside>
        ) : null}
      </div>
      {gate.confirm}
    </section>
  );
}
