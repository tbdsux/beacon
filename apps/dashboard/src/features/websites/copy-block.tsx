import { toast } from "sonner";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block";
import { useHighlightedCode } from "@/hooks/use-highlighted-code";

export function CopyBlock({
  code,
  label,
  language = "",
}: {
  code: string;
  label: string;
  /** A language from lib/highlighter.tsx; anything else renders as plain text. */
  language?: string;
}) {
  const lines = useHighlightedCode(code, language);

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
      <CodeBlockContent>
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  );
}
