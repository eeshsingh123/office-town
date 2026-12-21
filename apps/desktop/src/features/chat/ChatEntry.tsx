import type { AgentRecord } from "@office-town/contract";
import { ChevronRight, CornerDownRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { clockTime } from "../../ui/format.ts";
import { Markdown } from "../../ui/Markdown.tsx";
import menu from "../../ui/Menu.module.css";
import { SentFiles } from "../attachments/SentFiles.tsx";
import { ShownResult } from "../outputs/OutputCards.tsx";
import { DELEGATION_STATUS } from "../work/delegation-status.ts";
import { PieceIcon } from "../work/PieceIcon.tsx";
import { usePlan } from "../work/use-plan.ts";
import { useYourName, YouAvatar } from "../you/YouAvatar.tsx";
import styles from "./Chat.module.css";
import type { ChatItem, DelegationThread, ThreadState } from "./chat-items.ts";
import { MessageMenu } from "./MessageMenu.tsx";
import { TaggedText, useKnownPeople, useKnownTags } from "./Tags.tsx";

function Said({
  who,
  meta,
  children,
}: {
  who: AgentRecord | undefined;
  meta: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.said}>
      {who === undefined ? (
        <span className={styles.noAvatar} aria-hidden />
      ) : (
        <Avatar name={nameOf(who)} colour={who.colour} size={24} />
      )}
      <div className={styles.saidBody}>
        <div className={styles.meta}>
          {who === undefined ? null : <strong>{nameOf(who)}</strong>}
          {meta}
        </div>
        {children}
      </div>
    </div>
  );
}

// A brief can be long, with the agent's instructions; it opens on request.
function Brief({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className={open ? undefined : styles.clamped}>
        <Markdown text={text} />
      </div>
      <button type="button" className={styles.more} onClick={() => setOpen(!open)}>
        {open ? "Show less" : "Show all"}
      </button>
    </div>
  );
}

function Thread({
  head,
  state,
  brief,
  result,
}: {
  head: ReactNode;
  state: ThreadState;
  brief: string;
  result: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.thread}>
      <button
        type="button"
        className={styles.threadHead}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronRight size={14} className={open ? styles.turned : undefined} aria-hidden />
        <span className={styles.threadTitle}>{head}</span>
        <PieceIcon status={state} />
      </button>
      {open ? (
        <div className={styles.threadBody}>
          {brief === "" ? null : (
            <div>
              <div className={styles.label}>What to do</div>
              <Markdown text={brief} />
            </div>
          )}
          <div>
            <div className={styles.label}>Result</div>
            {result === undefined ? (
              <span className={styles.quiet}>Not yet.</span>
            ) : (
              <Markdown text={result} />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DelegationEntry({ thread }: { thread: DelegationThread }) {
  const worker = useApp((state) =>
    thread.workerId === undefined ? undefined : state.agents[thread.workerId],
  );
  const record = useApp((state) =>
    thread.delegationId === undefined ? undefined : state.delegations[thread.delegationId],
  );
  const state =
    thread.result === undefined && record !== undefined
      ? DELEGATION_STATUS[record.status].state
      : thread.state;
  const name = nameOf(worker) ?? thread.workerName ?? "a worker";
  return (
    <Thread
      head={
        <>
          {worker === undefined ? null : (
            <Avatar name={nameOf(worker)} colour={worker.colour} size={18} />
          )}
          Task for {name}
          {thread.result === undefined ? "" : ", with its result"}
        </>
      }
      state={state}
      brief={thread.brief}
      result={thread.result}
    />
  );
}

function HandoffEntry({
  item,
  goalId,
}: {
  item: Extract<ChatItem, { kind: "handoff" }>;
  goalId: string;
}) {
  const plan = usePlan(goalId);
  const departments = useApp((state) => state.departments);
  const piece = plan.find((one) => one.id === item.pieceId);
  const department =
    piece?.departmentId === undefined
      ? piece?.newDepartment?.name
      : departments[piece.departmentId]?.name;
  return (
    <Thread
      head={`Hand-off to ${department ?? "a department"}${piece === undefined ? "" : `: ${piece.title}`}`}
      state={item.state}
      brief={piece?.brief ?? ""}
      result={item.result}
    />
  );
}

interface ChatEntryProps {
  item: ChatItem;
  speaker: AgentRecord;
  noted: ReadonlySet<string>;
  goalId: string;
}

export function ChatEntry({ item, speaker, noted, goalId }: ChatEntryProps) {
  const from = useApp((state) =>
    item.kind === "passed" && item.from !== undefined ? state.agents[item.from] : undefined,
  );
  const lead = useApp((state) => {
    const departmentId = speaker.departmentId;
    const department = departmentId === undefined ? undefined : state.departments[departmentId];
    return department === undefined ? undefined : state.agents[department.leadAgentId];
  });
  const yourName = useYourName();
  const tags = useKnownTags();
  const people = useKnownPeople();
  const withPeople = (text: string) => <TaggedText text={text} tags={people} />;
  switch (item.kind) {
    case "user":
      return (
        <div className={styles.mine}>
          <MessageMenu text={item.text}>
            <div className={styles.bubble}>
              <Markdown
                text={item.text}
                renderText={(text) => <TaggedText text={text} tags={tags} />}
              />
            </div>
          </MessageMenu>
          <SentFiles uses={item.files} />
          <span className={`${styles.meta} ${styles.mineMeta}`}>
            <strong>{yourName}</strong> {clockTime(item.at)}
            <YouAvatar size={18} />
          </span>
          {noted.has(item.text.trim()) && lead !== undefined ? (
            <span className={styles.noted}>
              <CornerDownRight size={12} aria-hidden />
              Also sent to {nameOf(lead)}
            </span>
          ) : null}
        </div>
      );
    case "agent":
      return (
        <Said who={speaker} meta={` ${clockTime(item.at)}`}>
          <MessageMenu text={item.text}>
            <div className={menu.contents}>
              <Markdown text={item.text} renderText={withPeople} />
            </div>
          </MessageMenu>
        </Said>
      );
    case "passed":
      return (
        <Said
          who={from}
          meta={`${from === undefined ? "A" : " sent a"} ${item.brief ? "task" : "message"} at ${clockTime(item.at)}`}
        >
          <MessageMenu text={item.text}>
            <div className={menu.contents}>
              {item.brief ? (
                <Brief text={item.text} />
              ) : (
                <Markdown text={item.text} renderText={withPeople} />
              )}
            </div>
          </MessageMenu>
          <SentFiles uses={item.files} />
        </Said>
      );
    case "notice":
      return <p className={styles.notice}>{item.text}</p>;
    case "work":
      return <p className={styles.work}>{item.text}</p>;
    case "result":
      return <ShownResult sessionId={item.sessionId} shows={item.shows} />;
    case "delegation":
      return <DelegationEntry thread={item} />;
    case "handoff":
      return <HandoffEntry item={item} goalId={goalId} />;
  }
}
