import type { UserProfile } from "@office-town/contract";
import { AlignJustify, AlignLeft, Check, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { clearDrafts, useDraft } from "../../store/drafts.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ColourPicker } from "../../ui/ColourPicker.tsx";
import { DraftNote } from "../../ui/DraftNote.tsx";
import form from "../../ui/Form.module.css";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import { PointsField } from "../../ui/PointsField.tsx";
import { type Segment, Segments } from "../../ui/Segments.tsx";
import { showToast } from "../../ui/Toast.tsx";
import styles from "./YouView.module.css";
import { ANSWER_LENGTHS, ANSWER_STYLES, useYou } from "./you.ts";

const DRAFT = "you";

// A draft kept from an older version may hold more fields; only these count as a change.
const profileOf = ({ name, colour, about, answerStyle, answerNotes }: UserProfile) =>
  JSON.stringify({ name, colour, about, answerStyle, answerNotes });

const LENGTHS: Segment<string>[] = [
  { value: "", label: "No preference", icon: Minus },
  { value: ANSWER_LENGTHS[0], label: ANSWER_LENGTHS[0], icon: AlignLeft },
  { value: ANSWER_LENGTHS[1], label: ANSWER_LENGTHS[1], icon: AlignJustify },
];

export function YouView() {
  const saved = useYou();
  const [draft, setDraft] = useDraft<UserProfile>(DRAFT, saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const set = (change: Partial<UserProfile>) => setDraft({ ...draft, ...change });
  const changed = profileOf(draft) !== profileOf(saved);

  const length = ANSWER_LENGTHS.find((pick) => draft.answerStyle.includes(pick)) ?? "";
  const styled = draft.answerStyle.filter((pick) => !ANSWER_LENGTHS.some((one) => one === pick));

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const you = await api.saveYou(draft);
      useApp.setState({ you });
      clearDrafts(DRAFT);
      showToast("Saved. Applies from the next task.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={page.page} aria-labelledby="you-title">
      <div className={styles.column}>
        <div className={page.main}>
          <PageHeader
            id="you-title"
            title="Your profile"
            lead="Your name and colour in the app, and what agents read about you before each task."
          />

          <div className={form.form}>
            <section className={`${page.panel} ${styles.look}`} aria-label="How you appear">
              <Avatar name={draft.name.trim() || "You"} colour={draft.colour} size={96} />
              <div className={styles.lookFields}>
                <label className={form.field} htmlFor="you-name">
                  <span className={form.label}>Name</span>
                  <input
                    id="you-name"
                    className={`${form.input} ${styles.name}`}
                    value={draft.name}
                    maxLength={60}
                    placeholder="Your name"
                    onChange={(event) => set({ name: event.target.value })}
                  />
                </label>
                <div className={`${form.field} ${styles.colours}`}>
                  <span className={form.label}>Colour</span>
                  <ColourPicker
                    label="Your colour"
                    value={draft.colour}
                    onChange={(colour) => set({ colour })}
                  />
                </div>
              </div>
            </section>

            <section className={`${page.panel} ${styles.card}`} aria-labelledby="you-about">
              <div className={styles.head}>
                <h2 id="you-about" className={page.sectionTitle}>
                  About you
                </h2>
                <p className={form.hint}>Your work, what you know well and what you're new to.</p>
              </div>
              <PointsField
                label="About you"
                value={draft.about}
                placeholder="For example: I'm a backend developer"
                addLabel="Add a point"
                onChange={(about) => set({ about })}
              />
            </section>

            <section className={`${page.panel} ${styles.card}`} aria-labelledby="you-answers">
              <div className={styles.head}>
                <h2 id="you-answers" className={page.sectionTitle}>
                  How agents answer you
                </h2>
                <p className={form.hint}>
                  Agents read this as advice. To make them wait for your OK before they act, set
                  Permission to Manual in{" "}
                  <button
                    type="button"
                    className={styles.inlineLink}
                    onClick={() => navigate({ name: "settings", section: "new-tasks" })}
                  >
                    Settings
                  </button>
                  .
                </p>
              </div>
              <div className={form.field}>
                <span className={form.label}>Length</span>
                <div>
                  <Segments
                    label="Length"
                    value={length}
                    options={LENGTHS}
                    onChange={(pick) =>
                      set({ answerStyle: pick === "" ? styled : [pick, ...styled] })
                    }
                  />
                </div>
              </div>
              <div className={form.field}>
                <span className={form.label}>Style</span>
                <div className={form.row}>
                  {ANSWER_STYLES.map((pick) => {
                    const on = draft.answerStyle.includes(pick);
                    return (
                      <button
                        key={pick}
                        type="button"
                        className={`${form.chip} ${styles.pick}`}
                        aria-pressed={on}
                        onClick={() =>
                          set({
                            answerStyle: on
                              ? draft.answerStyle.filter((known) => known !== pick)
                              : [...draft.answerStyle, pick],
                          })
                        }
                      >
                        {on ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}
                        {pick}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className={form.field}>
                <span className={form.label}>Anything else</span>
                <PointsField
                  label="Anything else about how you like answers"
                  value={draft.answerNotes}
                  placeholder="For example: Show me the code before you explain it"
                  addLabel="Add a point"
                  onChange={(answerNotes) => set({ answerNotes })}
                />
              </div>
            </section>

            {error === undefined ? null : (
              <p className={form.error} role="alert">
                {error}
              </p>
            )}
            <div className={`${form.actions} ${form.sticky}`}>
              <DraftNote scope={DRAFT} editing />
              <Button
                variant="primary"
                disabled={!changed}
                busy={saving}
                onClick={() => void save()}
              >
                Save
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
