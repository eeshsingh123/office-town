import type { LibraryItem } from "@office-town/contract";
import { Plus, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { useWorkspaces } from "../../store/workspaces.ts";
import { Button } from "../../ui/Button.tsx";
import { ChoiceMenu } from "../../ui/ChoiceMenu.tsx";
import form from "../../ui/Form.module.css";
import menu from "../../ui/Menu.module.css";
import { showToast } from "../../ui/Toast.tsx";
import { typeLabel } from "../attachments/kinds.ts";
import styles from "./Library.module.css";
import {
  audienceNames,
  givenDirectly,
  givenToSomeone,
  type Holder,
  reaches,
  useLibrary,
  withHolder,
} from "./library.ts";

async function give(item: LibraryItem, holder: Holder, on: boolean): Promise<void> {
  try {
    await api.changeLibraryItem(item.id, { givenTo: withHolder(item.givenTo, holder, on) });
  } catch (failure) {
    showToast(failure instanceof Error ? failure.message : String(failure));
  }
}

// What a department or one agent gets in every task, from its workspace's Library.
export function FilesSection({
  workspaceId: first,
  workspaceIds = [first],
  holder,
  name,
}: {
  workspaceId: string;
  // A department that works in several workspaces picks whose Library to show.
  workspaceIds?: readonly string[];
  holder: Holder;
  name: string;
}) {
  const [picked, setPicked] = useState(first);
  const workspaceId = workspaceIds.includes(picked) ? picked : first;
  const workspaces = useWorkspaces();
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const items = useLibrary(workspaceId);
  const given = items.filter((item) => reaches(item, holder));
  const others = items.filter((item) => !reaches(item, holder));
  const openLibrary = () => navigate({ name: "workspace", workspaceId, tab: "library" });

  return (
    <div className={styles.files}>
      <div className={styles.filesHead}>
        <span className={form.label}>Files</span>
        <span className={form.row}>
          {workspaceIds.length < 2 ? null : (
            <ChoiceMenu
              label="Workspace"
              value={workspaceId}
              choices={workspaceIds.map((id) => ({
                value: id,
                label: workspaces?.find((workspace) => workspace.id === id)?.name ?? "A workspace",
              }))}
              onChange={setPicked}
            />
          )}
          <Button variant="ghost" onClick={openLibrary}>
            Open Library
          </Button>
          {items.length === 0 ? null : (
            <DropdownMenu.Root>
              {/* Off on the trigger, not the button, or a click still opens an empty menu. */}
              <DropdownMenu.Trigger asChild disabled={others.length === 0}>
                <Button
                  title={
                    others.length === 0
                      ? `Every file in the Library is already given to ${name}.`
                      : undefined
                  }
                >
                  <Plus size={14} aria-hidden />
                  Add from Library
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={`${menu.surface} ${styles.menu}`}
                  align="end"
                  sideOffset={4}
                >
                  {others.map((item) => (
                    <DropdownMenu.Item
                      key={item.id}
                      className={menu.item}
                      onSelect={() => void give(item, holder, true)}
                    >
                      <span className={styles.tile} aria-hidden>
                        {typeLabel(item.file.name, item.file.kind)}
                      </span>
                      <span className={menu.itemText}>
                        {item.file.name}
                        <span className={menu.itemDescription}>
                          Given to: {audienceNames(item.givenTo, departments, agents)}
                        </span>
                      </span>
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
        </span>
      </div>
      {/* An empty Library shows only its link (a2-32). */}
      {items.length === 0 ? null : given.length === 0 ? (
        <p className={form.hint}>Nothing given to {name} yet.</p>
      ) : (
        <ul className={styles.fileList} aria-label={`Files ${name} gets`}>
          {given.map((item) => {
            const direct = givenDirectly(item, holder);
            const last = direct && !givenToSomeone(withHolder(item.givenTo, holder, false));
            return (
              <li key={item.id} className={styles.fileRow}>
                <span className={styles.tile} aria-hidden>
                  {typeLabel(item.file.name, item.file.kind)}
                </span>
                <span className={styles.nameText}>
                  <b title={item.file.path}>{item.file.name}</b>
                </span>
                <span className={styles.from}>
                  {direct
                    ? "Added here"
                    : item.givenTo.everyone
                      ? "Everyone"
                      : `From ${departments[holder.departmentId]?.name ?? "the team"}`}
                </span>
                {direct ? (
                  <Button
                    icon
                    variant="ghost"
                    disabled={last}
                    title={
                      last ? "No one else has this file. Remove it in the Library." : undefined
                    }
                    aria-label={`Stop giving ${item.file.name} to ${name}`}
                    onClick={() => void give(item, holder, false)}
                  >
                    <X size={14} aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
