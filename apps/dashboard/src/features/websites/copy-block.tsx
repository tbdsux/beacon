import { toast } from "sonner";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "@/components/ui/code-block";

export function CopyBlock({ code, label }: { code: string; label: string }) {
  return (
    <CodeBlock>
      <CodeBlockActions>
        <CodeBlockCopyButton
          value={code}
          aria-label={`Copy ${label}`}
          onClick={() => {
            // Undefined outside secure contexts, e.g. a self-hosted dashboard on plain-HTTP LAN.
            if (!navigator.clipboard) {
              toast.error(
                "Couldn't copy. Select the text and copy it manually.",
              );
            }
          }}
        />
      </CodeBlockActions>
      <CodeBlockContent>{code}</CodeBlockContent>
    </CodeBlock>
  );
}
