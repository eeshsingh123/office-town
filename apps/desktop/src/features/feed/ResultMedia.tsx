import type { OutputRecord } from "@office-town/contract";
import { useEffect, useRef, useState } from "react";
import { fileAddress } from "../../api/client.ts";
import { navigate } from "../../store/app-store.ts";
import { KIND_LABELS, type ViewKind, viewKindOf } from "../outputs/kinds.ts";
import { openOutput } from "../outputs/OutputCards.tsx";
import { KindIcon, pictureSource } from "../outputs/Picture.tsx";
import { sharpen, usePagePicture } from "../outputs/use-page-picture.ts";
import { useResults } from "../outputs/use-task-outputs.ts";
import styles from "./ResultMedia.module.css";

// As on a social feed: up to four tiles in a fixed frame, the last one counting the rest.
const TILES = 4;
const TEXT_KINDS = new Set<ViewKind>(["markdown", "code", "table"]);
const TEXT_BYTES = 1500;
const LAYOUTS = ["", styles.one, styles.two, styles.three, styles.four];

// A document's opening as plain lines, without heading marks or emphasis.
const plain = (text: string) => text.replace(/^#{1,6}\s+/gm, "").replace(/\*\*|__|`/g, "");

// By output and version, so scrolling back does not read the file again.
const opening = new Map<string, string>();

// A text file's first lines, read once the tile comes into view.
function useOpening(output: OutputRecord, wanted: boolean) {
  const box = useRef<HTMLButtonElement>(null);
  const key = `${output.id}:${output.updatedAt}`;
  const [text, setText] = useState(opening.get(key));
  useEffect(() => {
    const element = box.current;
    const { target } = output;
    if (!wanted || text !== undefined || element === null || target.kind !== "file") return;
    let current = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting !== true) return;
      observer.disconnect();
      fetch(fileAddress(output.taskId, { path: target.path }, TEXT_BYTES))
        .then((response) => (response.ok ? response.text() : ""))
        .then((read) => {
          opening.set(key, read);
          if (current) setText(read);
        })
        .catch(() => {
          // The tile keeps its icon.
        });
    });
    observer.observe(element);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [output, key, wanted, text]);
  return { box, text };
}

function Tile({ output, more, taskId }: { output: OutputRecord; more: number; taskId: string }) {
  usePagePicture(output);
  const kind = viewKindOf(output.target);
  const picture = pictureSource(output);
  const { box, text } = useOpening(output, picture === undefined && TEXT_KINDS.has(kind));
  const label = more > 0 ? "See all files" : `Open ${output.title}`;
  return (
    <button
      ref={box}
      type="button"
      className={styles.tile}
      aria-label={label}
      title={more > 0 ? undefined : output.title}
      onClick={() =>
        more > 0 ? navigate({ name: "task", taskId, tab: "outputs" }) : openOutput(output)
      }
    >
      {picture !== undefined ? (
        <img
          className={kind === "image" ? styles.whole : styles.fromTop}
          src={picture}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={(event) => sharpen(output, event.currentTarget)}
        />
      ) : text !== undefined && text.trim() !== "" ? (
        <span className={styles.paper} aria-hidden>
          {kind === "markdown" ? plain(text) : text}
        </span>
      ) : (
        <span className={styles.blank} aria-hidden>
          <KindIcon kind={kind} size={28} />
        </span>
      )}
      <span className={picture === undefined ? styles.caption : styles.captionOver}>
        <KindIcon kind={kind} size={13} />
        <span className={styles.captionText}>{output.title}</span>
        <span className={styles.kind}>{KIND_LABELS[kind]}</span>
      </span>
      {more > 0 ? <span className={styles.more}>+{more}</span> : null}
    </button>
  );
}

// A result post's outputs, newest first, each one click from its viewer.
export function ResultMedia({
  taskId,
  className,
}: {
  taskId: string;
  className?: string | undefined;
}) {
  const results = useResults(taskId);
  if (results.length === 0) return null;
  const shown = results.slice(0, TILES);
  const rest = results.length - shown.length;
  return (
    <div className={`${styles.grid} ${LAYOUTS[shown.length]} ${className ?? ""}`}>
      {shown.map((output, index) => (
        <Tile
          key={output.id}
          output={output}
          taskId={taskId}
          more={index === shown.length - 1 ? rest : 0}
        />
      ))}
    </div>
  );
}
