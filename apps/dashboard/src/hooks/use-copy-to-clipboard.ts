import * as React from "react";

export function useCopyToClipboard({
  timeout = 2000,
}: { timeout?: number } = {}) {
  // A timestamp rather than a boolean, so a second copy restarts the timer.
  const [copiedAt, setCopiedAt] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (copiedAt === null) return;

    const timer = setTimeout(() => setCopiedAt(null), timeout);

    return () => clearTimeout(timer);
  }, [copiedAt, timeout]);

  const copy = React.useCallback(async (text: string) => {
    try {
      // navigator.clipboard is missing on insecure pages, which throws here too.
      await navigator.clipboard.writeText(text);
      setCopiedAt(Date.now());

      return true;
    } catch {
      return false;
    }
  }, []);

  return { copied: copiedAt !== null, copy };
}
