import type { AttachmentKind, LibraryAudience, LibraryItem } from "@office-town/contract";
import { FileText, FolderOpen, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { shell } from "../../shell.ts";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { ContextMenu, type MenuContent, MoreMenu } from "../../ui/ActionMenu.tsx";
import { Button } from "../../ui/Button.tsx";
import { ChoiceMenu } from "../../ui/ChoiceMenu.tsx";
import { ClearFilters } from "../../ui/ClearFilters.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import { FilterBar } from "../../ui/FilterBar.tsx";
import form from "../../ui/Form.module.css";
import { ago } from "../../ui/format.ts";
import { Notice } from "../../ui/Notice.tsx";
import page from "../../ui/Page.module.css";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { useFileDrop } from "../../ui/use-file-drop.ts";
import { fileMenu } from "../attachments/file-menu.ts";
import { sizeText, typeLabel } from "../attachments/kinds.ts";
import { GivenToMenu, useHolders } from "./GivenToMenu.tsx";
import styles from "./Library.module.css";
import { addFiles, addFolder, EVERYONE, replaceFile, usedText, useLibrary } from "./library.ts";

const PAGE = 50;

type Kind = AttachmentKind | "all";
// "" shows all, "everyone" the items given to everyone, else a department's id.
type Audience = string;

const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "file", label: "Files" },
  { value: "image", label: "Images" },
  { value: "folder", label: "Folders" },
];

const errorText = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

// One list for a Library item's "…" and right-click menus (D-89): the file's own actions, then
// Replace and Remove.
function itemMenu(item: LibraryItem, replace: () => void): MenuContent {
  const { file } = item;
  const own = fileMenu(file.path, file.kind).actions;
  return {
    actions: [
      ...own,
      ...(file.kind === "folder"
        ? []
        : [{ label: "Replace with a new version", icon: RefreshCw, run: replace }]),
      {
        label: "Remove from Library",
        icon: Trash2,
        danger: true,
        run: async () => {
          await api.removeLibraryItem(item.id);
          showToast(`Removed ${file.name}`);
        },
      },
    ],
  };
}

function Row({ item }: { item: LibraryItem }) {
  const input = useRef<HTMLInputElement>(null);
  const adder = useApp((state) =>
    item.addedByAgentId === undefined ? undefined : state.agents[item.addedByAgentId],
  );
  const { file } = item;
  const meta = [
    file.kind === "folder" ? "Linked folder" : sizeText(file.bytes ?? 0),
    adder === undefined
      ? `Added ${ago(item.createdAt)}`
      : `Added by ${nameOf(adder)} ${ago(item.createdAt)}`,
  ];
  const menuOf = () => itemMenu(item, () => input.current?.click());
  // Clicking the name opens it, where it can be opened safely.
  const open = fileMenu(file.path, file.kind).actions.find((action) => action.label === "Open");
  return (
    <ContextMenu menu={menuOf}>
      <li className={styles.row}>
        <input
          ref={input}
          type="file"
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (chosen === undefined) return;
            replaceFile(item.id, chosen)
              .then(() => showToast(`Replaced ${file.name}`))
              .catch((failure: unknown) => showToast(errorText(failure)));
          }}
        />
        <span className={styles.nameCell}>
          <span className={`${styles.tile} centred`} aria-hidden>
            {typeLabel(file.name, file.kind)}
          </span>
          <span className={styles.nameText}>
            {open?.run === undefined ? (
              <b title={file.path}>{file.name}</b>
            ) : (
              <button
                type="button"
                className={styles.nameButton}
                title={file.path}
                onClick={() => void open.run?.()}
              >
                {file.name}
              </button>
            )}
            <span>{meta.join(", ")}</span>
          </span>
        </span>
        <GivenToMenu item={item} />
        <span className={styles.used}>{usedText(item)}</span>
        <MoreMenu label={`More for ${file.name}`} menu={menuOf} />
      </li>
    </ContextMenu>
  );
}

// A workspace's reference files and folders, each given to everyone or to some of its teams.
export function LibraryTab({ workspaceId }: { workspaceId: string }) {
  const items = useLibrary(workspaceId);
  const holders = useHolders(workspaceId);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [audience, setAudience] = useState<Audience>("");
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);

  const words = query.trim().toLowerCase();
  const memberIds = new Set(
    holders.find(({ department }) => department.id === audience)?.members.map(({ id }) => id),
  );
  const shown = items.filter(({ file, givenTo }) => {
    if (words !== "" && !file.name.toLowerCase().includes(words)) return false;
    if (kind !== "all" && file.kind !== kind) return false;
    if (audience === "everyone") return givenTo.everyone;
    if (audience === "") return true;
    return (
      givenTo.departmentIds.includes(audience) || givenTo.agentIds.some((id) => memberIds.has(id))
    );
  });
  // Added while a department is shown, an item goes to that department.
  const givenTo: LibraryAudience =
    audience === "" || audience === "everyone"
      ? EVERYONE
      : { everyone: false, departmentIds: [audience], agentIds: [] };

  const track = async (count: number, work: () => Promise<string[]>) => {
    setAdding((now) => now + count);
    try {
      const failed = await work();
      setErrors((now) => [...now, ...failed]);
    } finally {
      setAdding((now) => now - count);
    }
  };
  const add = (files: File[]) => {
    if (files.length > 0) void track(files.length, () => addFiles(workspaceId, files, givenTo));
  };
  const link = (path: string) =>
    track(1, () =>
      addFolder(workspaceId, path, givenTo).then(
        () => [],
        (failure: unknown) => [`Could not add ${path}: ${errorText(failure)}`],
      ),
    );
  const pickFolders = async () => {
    const paths = (await shell?.pickFolders()) ?? [];
    await Promise.all(paths.map(link));
  };
  const { dragging, handlers: drop } = useFileDrop(add, (folder) => {
    if (shell !== undefined) void link(shell.pathOf(folder));
    else setErrors((now) => [...now, `Folders can be added in the app only: ${folder.name}`]);
  });

  const counts = (value: Kind) => items.filter((item) => item.file.kind === value).length;
  // Filters show only once they have something to narrow.
  const kinds = new Set(items.map((item) => item.file.kind)).size;

  return (
    <section
      className={`${styles.tab} ${dragging ? styles.dropping : ""}`}
      aria-label="Library"
      {...drop}
    >
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <FilterBar
        end={
          <span className={styles.add} data-tour="library-add">
            {shell === undefined ? null : (
              <Button onClick={() => void pickFolders()}>
                <FolderOpen size={14} aria-hidden />
                Add folders
              </Button>
            )}
            <Button variant="primary" onClick={() => input.current?.click()}>
              <Plus size={14} aria-hidden />
              Add files
            </Button>
          </span>
        }
      >
        {items.length >= 8 || query !== "" ? (
          <SearchBox
            value={query}
            onChange={(value) => setQuery(value)}
            label="Search the Library"
          />
        ) : null}
        {items.length === 0 ? null : (
          <ChoiceMenu
            label="Given to"
            value={audience}
            choices={[
              { value: "", label: "All" },
              { value: "everyone", label: "Everyone" },
              ...holders.map(({ department }) => ({
                value: department.id,
                label: department.name,
              })),
            ]}
            onChange={setAudience}
          />
        )}
        {kinds < 2 && kind === "all" ? null : (
          <ChoiceMenu
            label="Type"
            value={kind}
            choices={KINDS.map((choice) =>
              choice.value === "all"
                ? choice
                : { ...choice, label: `${choice.label} (${counts(choice.value)})` },
            )}
            onChange={setKind}
          />
        )}
        <ClearFilters
          shown={query !== "" || audience !== "" || kind !== "all"}
          onClear={() => {
            setQuery("");
            setAudience("");
            setKind("all");
          }}
        />
      </FilterBar>

      {adding > 0 ? (
        <p className={form.hint} role="status">
          Adding {adding} {adding === 1 ? "item" : "items"}
        </p>
      ) : null}
      {errors.length === 0 ? null : (
        <Notice
          tone="bad"
          title={
            errors.length === 1 ? "A file was not added" : `${errors.length} files were not added`
          }
          actions={<Button onClick={() => setErrors([])}>Dismiss</Button>}
        >
          {errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </Notice>
      )}

      {items.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            icon={FileText}
            title="No files yet"
            hint="Drop files or folders here. Agents get them as reference in every task."
          />
        </div>
      ) : shown.length === 0 ? (
        <NoMatch title="Nothing matches" hint="Try a different word, or show all." />
      ) : (
        <div className={styles.table}>
          <div className={styles.head} aria-hidden>
            <span>Name</span>
            <span>Given to</span>
            <span>Used</span>
            <span />
          </div>
          <ul className={styles.rows} aria-label="Library items">
            {shown.slice(0, limit).map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </ul>
        </div>
      )}
      {shown.length <= limit ? null : (
        <div className={page.row}>
          <Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </section>
  );
}
