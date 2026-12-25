import { useState } from "react";

export function useAnswer() {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (answer: () => Promise<void>) => {
    setSending(true);
    setError(undefined);
    try {
      await answer();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setSending(false);
    }
  };
  return { sending, error, run };
}
