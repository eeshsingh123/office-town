import { type ConnectorRecord, providerOf } from "@office-town/contract";
import { useApp } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import { showToast } from "../../ui/Toast.tsx";
import styles from "./Connectors.module.css";
import { renewsHere, signIn } from "./connectors.ts";

// Signs a provider app in: a button where its provider gives a page, else where to do it. Filled
// only where the app needs the user; a Set up in a list stays quiet.
export function RenewAction({
  route,
  label,
  primary = false,
  onDone,
}: {
  route: ConnectorRecord;
  label: string;
  primary?: boolean;
  // Once the provider's page is open, such as to close the side sheet it was in.
  onDone?: () => void;
}) {
  const harnesses = useApp((state) => state.harnesses);
  if (renewsHere(route)) {
    return (
      <Button
        variant={primary ? "primary" : "secondary"}
        className={styles.raised}
        onClick={() =>
          signIn(route.id).then(onDone, (failure: unknown) =>
            showToast(failure instanceof Error ? failure.message : String(failure)),
          )
        }
      >
        {label}
      </Button>
    );
  }
  const provider = providerOf(route.setup.kind) ?? "";
  const name = harnesses.find(({ harness }) => harness === provider)?.name ?? provider;
  return <span className={styles.hint}>Sign in through {name}</span>;
}
