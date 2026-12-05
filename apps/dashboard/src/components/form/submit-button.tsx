import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useFormContext } from "./form-context";

export function SubmitButton({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const form = useFormContext();

  return (
    <form.Subscribe selector={(s) => [s.canSubmit, s.isSubmitting] as const}>
      {([canSubmit, isSubmitting]) => (
        <Button
          type="submit"
          className={className}
          disabled={!canSubmit || isSubmitting}
        >
          {isSubmitting ? "Please wait…" : children}
        </Button>
      )}
    </form.Subscribe>
  );
}
