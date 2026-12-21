import type { AgentRecord } from "@office-town/contract";
import { ArrowUp, Info } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf as agentNameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { useDraft } from "../../store/drafts.ts";
import { isOpen } from "../../store/records.ts";
import { Button } from "../../ui/Button.tsx";
import fileStyles from "../attachments/Attachments.module.css";
import { AttachButton, PickedFiles } from "../attachments/PickedFiles.tsx";
import { useAttachments } from "../attachments/use-attachments.ts";
import { useSeesImages } from "../attachments/use-sees-images.ts";
import { useLibrary } from "../library/library.ts";
import { useLibraryPicker } from "../library/use-library-picker.tsx";
import { useOffice } from "../office/office-state.ts";
import { AgentGoneModel, useGoneModel } from "../profiles/GoneModel.tsx";
import styles from "./Chat.module.css";
import { appTags, TagLayer, usePeopleToTag, useTaggableApps, useTagPicker } from "./Tags.tsx";

// Only a lead at work gets the note.
function useLead(agent: AgentRecord) {
  return useApp((state) => {
    const department =
      agent.departmentId === undefined ? undefined : state.departments[agent.departmentId];
    if (department === undefined || department.leadAgentId === agent.id) return undefined;
    return state.agents[department.leadAgentId];
  });
}

// Its department's, else that of the task it worked on last.
function useWorkspaceOf(agent: AgentRecord): string | undefined {
  return useApp((state) => {
    if (agent.departmentId !== undefined) return state.departments[agent.departmentId]?.workspaceId;
    const latest = Object.values(state.sessions)
      .filter((session) => session.agentId === agent.id)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return latest === undefined ? undefined : state.tasks[latest.taskId]?.task.workspaceId;
  });
}

function leadAtWork(leadId: string): boolean {
  return Object.values(useApp.getState().sessions).some(
    (session) => session.agentId === leadId && isOpen(session),
  );
}

// A worker's lead hears of it (D-49).
// `latestGoal` is where a message goes unless it follows up an older goal (D-88).
export function Composer({
  agent,
  latestGoal,
  nameOf,
  onNoted,
}: {
  agent: AgentRecord;
  latestGoal: string | undefined;
  nameOf: (taskId: string) => string | undefined;
  onNoted: (text: string) => void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const compose = useOffice((state) => state.compose);
  // A follow-up goes to the goal it was opened from, not to a newer one.
  const [followUp, setFollowUp] = useState<string>();
  const lead = useLead(agent);
  const [text, setText] = useDraft(`chat.${agent.id}.text`, "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const attached = useAttachments(`chat.${agent.id}.files`);
  const { harness, environment, model } = agent.settings;
  const seesImages = useSeesImages({ harness, environment, ...(model ? { model } : {}) });
  // Nothing reaches an agent on a model that is gone until another is picked (D-155).
  const gone = useGoneModel([agent.settings]);
  const library = useLibrary(useWorkspaceOf(agent));
  const picker = useLibraryPicker({
    items: library,
    text,
    setText,
    field,
    onPick: attached.addFromLibrary,
  });

  const people = usePeopleToTag(agent);
  const apps = useTaggableApps(agent);
  const tags = [...people, ...appTags(apps)];
  const tagPicker = useTagPicker({ tags, text, setText, field });

  useEffect(() => {
    if (compose === undefined) return;
    setFollowUp(compose.taskId);
    field.current?.focus();
    useOffice.setState({ compose: undefined });
  }, [compose]);

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    const message = text.trim();
    if (message === "" || sending || attached.adding || gone !== undefined) return;
    setSending(true);
    setError(undefined);
    const noted = lead !== undefined && leadAtWork(lead.id);
    try {
      await api.messageAgent(agent.id, message, followUp, attached.ids);
      if (noted) onNoted(message);
      setText("");
      attached.clear();
      setFollowUp(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSending(false);
    }
  };
  const target = followUp ?? latestGoal;
  const to = target === undefined ? undefined : nameOf(target);
  const onKeyDown = (event: KeyboardEvent) => {
    if (picker.onKeyDown(event) || tagPicker.onKeyDown(event)) return;
    // Enter while an input method composes picks a word; it does not send.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      void send(event);
    }
  };

  return (
    <form
      className={`${styles.composer} ${attached.dragging ? fileStyles.dropping : ""}`}
      onSubmit={send}
      {...attached.dropHandlers}
    >
      {to === undefined ? null : (
        <p className={styles.to}>
          To <strong>{to}</strong>
        </p>
      )}
      {error === undefined ? null : (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <AgentGoneModel agent={agent} gone={gone} />
      <PickedFiles files={attached} seesImages={seesImages} />
      <div className={styles.box}>
        {picker.list}
        {tagPicker.list}
        <AttachButton files={attached} library={library} className={fileStyles.attach} />
        <label htmlFor={id} className="visually-hidden">
          Message {agentNameOf(agent)}
        </label>
        <TagLayer field={field} text={text} tags={tags} />
        <textarea
          id={id}
          ref={field}
          rows={1}
          value={text}
          placeholder={`Message ${agentNameOf(agent)}`}
          {...(tagPicker.open ? tagPicker.comboboxProps : picker.comboboxProps)}
          onChange={(change) => {
            setText(change.target.value);
            picker.onInput(change.target.value, change.target.selectionStart);
            tagPicker.onInput(change.target.value, change.target.selectionStart);
          }}
          onBlur={() => {
            picker.close();
            tagPicker.close();
          }}
          onKeyDown={onKeyDown}
          onPaste={attached.onPaste}
        />
        <Button
          type="submit"
          variant="primary"
          icon
          aria-label="Send"
          disabled={text.trim() === "" || sending || attached.adding || gone !== undefined}
        >
          <ArrowUp size={16} aria-hidden />
        </Button>
      </div>
      {lead === undefined ? null : (
        <p className={styles.hint}>
          <Info size={12} aria-hidden />
          {agentNameOf(lead)}, the lead, also sees your message.
        </p>
      )}
    </form>
  );
}
