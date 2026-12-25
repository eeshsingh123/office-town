import { AlertDialog } from "radix-ui";
import { type ReactNode, useState } from "react";
import { Button, type ButtonProps } from "./Button.tsx";
import dialog from "./Dialog.module.css";
import { AlertContent } from "./DialogContent.tsx";

// What a Stop or a Delete asks before it runs.
export interface Ask {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<void>;
}

// A button whose action asks first: a stray click must not end work.
export function ConfirmButton({ ask, ...button }: { ask: Ask } & Omit<ButtonProps, "onClick">) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button {...button} onClick={() => setAsking(true)} />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={ask.title}
        description={ask.description}
        confirmLabel={ask.confirmLabel}
        danger
        onConfirm={ask.run}
      />
    </>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  // Closes the dialog once it resolves; a failure is shown in it.
  onConfirm: () => Promise<void>;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  danger = false,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const confirm = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    setBusy(false);
  };
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        setError(undefined);
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={dialog.overlay} />
        <AlertContent className={dialog.content}>
          <AlertDialog.Title className={dialog.title}>{title}</AlertDialog.Title>
          <AlertDialog.Description className={dialog.description}>
            {description}
          </AlertDialog.Description>
          {children}
          {error === undefined ? null : (
            <p className={dialog.error} role="alert">
              {error}
            </p>
          )}
          <div className={dialog.actions}>
            <AlertDialog.Cancel asChild>
              <Button variant="ghost">Cancel</Button>
            </AlertDialog.Cancel>
            <Button variant={danger ? "dangerFilled" : "primary"} onClick={confirm} busy={busy}>
              {confirmLabel}
            </Button>
          </div>
        </AlertContent>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
