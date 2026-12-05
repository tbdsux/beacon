import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyBlock({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }

    const id = setTimeout(() => setCopied(false), 1500);

    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      // Undefined outside secure contexts, e.g. a self-hosted dashboard on plain-HTTP LAN.
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  };

  return (
    // min-w-0: long lines scroll inside the <pre> instead of widening grid/flex parents.
    <div className="relative min-w-0">
      <pre className="bg-muted overflow-x-auto rounded-md p-3 pr-12 font-mono text-xs leading-relaxed">
        {code}
      </pre>
      <Button
        variant="ghost"
        size="icon"
        className="bg-muted absolute top-1.5 right-1.5 size-7"
        aria-label={`Copy ${label}`}
        onClick={() => void copy()}
      >
        {copied ? (
          <HugeiconsIcon
            strokeWidth={2}
            icon={Tick02Icon}
            className="size-3.5"
          />
        ) : (
          <HugeiconsIcon
            strokeWidth={2}
            icon={Copy01Icon}
            className="size-3.5"
          />
        )}
      </Button>
    </div>
  );
}
