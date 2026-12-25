import { AlertDialog, Dialog } from "radix-ui";
import { type ComponentProps, useRef } from "react";

// Dialogs here open from state, not from a Radix trigger, so what opened one is remembered and
// gets the keyboard back once it closes.
function useReturnFocus() {
  const opener = useRef<Element>(null);
  return {
    remember: () => {
      opener.current = document.activeElement;
    },
    giveBack: (event: Event) => {
      if (!(opener.current instanceof HTMLElement) || !opener.current.isConnected) return;
      event.preventDefault();
      opener.current.focus({ preventScroll: true });
    },
  };
}

export function DialogContent({
  onOpenAutoFocus,
  ...props
}: ComponentProps<typeof Dialog.Content>) {
  const { remember, giveBack } = useReturnFocus();
  return (
    <Dialog.Content
      {...props}
      onOpenAutoFocus={(event) => {
        remember();
        onOpenAutoFocus?.(event);
      }}
      onCloseAutoFocus={giveBack}
    />
  );
}

export function AlertContent(props: ComponentProps<typeof AlertDialog.Content>) {
  const { remember, giveBack } = useReturnFocus();
  return <AlertDialog.Content {...props} onOpenAutoFocus={remember} onCloseAutoFocus={giveBack} />;
}
