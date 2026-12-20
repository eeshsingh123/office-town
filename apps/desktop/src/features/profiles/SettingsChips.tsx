import type { RoleSettings } from "@office-town/contract";
import { useApp } from "../../store/app-store.ts";
import { ChoiceMenu } from "../../ui/ChoiceMenu.tsx";
import menu from "../../ui/Menu.module.css";
import { ModelChip } from "../new-task/ModelChip.tsx";
import { useAccountLabels } from "../usage/identity.ts";
import { fullest, limitLine, roomiest, sameEnvironment } from "../usage/limits.ts";

export type ChipSettings = RoleSettings;

interface SettingsChipsProps {
  value: ChipSettings;
  onChange: (next: ChipSettings) => void;
  placeholder?: string | undefined;
}

const AUTOMATIC = "~automatic";

// Shown once there is more than one account to pick from (D-61).
export function AccountChip({
  value,
  onChange,
}: {
  value: ChipSettings;
  onChange: (next: ChipSettings) => void;
}) {
  const accounts = useApp((state) => state.accounts);
  const limits = useApp((state) => state.limits);
  const labelOf = useAccountLabels();
  const mine = accounts.filter(
    (account) =>
      account.harness === value.harness && sameEnvironment(account.environment, value.environment),
  );
  if (mine.length < 2) return null;
  const room = (accountId: string) => {
    const full = fullest(limits[accountId]);
    return full === undefined ? undefined : limitLine(full);
  };
  const best = roomiest(mine, limits);
  return (
    <ChoiceMenu
      label="Account"
      value={value.accountId ?? AUTOMATIC}
      choices={[
        {
          value: AUTOMATIC,
          label: "Automatic",
          ...(best === undefined
            ? {}
            : { description: `The account with the most usage left (now ${labelOf(best)})` }),
        },
        ...mine.map((account) => {
          const description = room(account.id);
          return {
            value: account.id,
            label: labelOf(account),
            ...(description === undefined ? {} : { description }),
          };
        }),
      ]}
      onChange={(next) => {
        const { accountId: _, ...rest } = value;
        onChange(next === AUTOMATIC ? rest : { ...rest, accountId: next });
      }}
    />
  );
}

export function SettingsChips({ value, onChange, placeholder }: SettingsChipsProps) {
  return (
    <>
      <ModelChip
        value={value}
        recent={[]}
        onChange={onChange}
        triggerClassName={menu.chip}
        placeholder={placeholder}
      />
      <AccountChip value={value} onChange={onChange} />
    </>
  );
}
