import type { ImproveKind } from "@office-town/contract";
import type { ComponentProps, ReactNode } from "react";
import { MarkdownField } from "../../ui/MarkdownField.tsx";
import { ImproveButton, ImproveField, ImprovePanel, useImprove } from "./Improve.tsx";

type LongTextFieldProps = ComponentProps<typeof MarkdownField> & {
  // What Improve rewrites this text as (D-162).
  kind: ImproveKind;
  // What the text belongs to, such as "Instructions for a Researcher in Marketing".
  context?: string | undefined;
  // Off while the box has no use for Improve, such as a describe box once it has drafted.
  improves?: boolean;
  // Off where the box's own bar already shows the drafting model.
  withModel?: boolean;
  // The box around the text when it has a bar of its own: it places the text and Improve, so
  // each form keeps its own layout. Without one, Improve sits in the text's corner.
  frame?: (parts: { text: ReactNode; improve: ReactNode }) => ReactNode;
  // Between the box and Improve's progress, such as a hint.
  under?: ReactNode;
};

// One long text a person writes: formatted until clicked, with Improve in its box and Improve's
// progress, suggestion and questions under it (D-165, D-167). A new field is this one component.
export function LongTextField({
  kind,
  context,
  improves = true,
  withModel = true,
  frame,
  under,
  ...field
}: LongTextFieldProps) {
  const improve = useImprove({ kind, value: field.value, onChange: field.onChange, context });
  const text = <MarkdownField {...field} />;
  const button = improves ? <ImproveButton improve={improve} withModel={withModel} /> : null;
  return (
    <>
      {frame !== undefined ? (
        frame({ text, improve: button })
      ) : improves ? (
        <ImproveField improve={improve}>{text}</ImproveField>
      ) : (
        text
      )}
      {under}
      {improves ? <ImprovePanel improve={improve} /> : null}
    </>
  );
}
