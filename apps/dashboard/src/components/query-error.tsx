import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { errorMessage } from "@/lib/errors";

/** Inline replacement for content whose query failed. */
export function QueryError({
  error,
  className,
}: {
  error: unknown;
  className?: string;
}) {
  return (
    <Alert variant="destructive" className={className}>
      <AlertTitle>Couldn&apos;t load this</AlertTitle>
      <AlertDescription>{errorMessage(error)}</AlertDescription>
    </Alert>
  );
}
