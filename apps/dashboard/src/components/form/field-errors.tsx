export function fieldErrorMessages(errors: unknown[]): string[] {
  return errors
    .map((e) =>
      typeof e === "string"
        ? e
        : (e as { message?: string } | undefined)?.message,
    )
    .filter((m): m is string => Boolean(m));
}

/** `aria-describedby` from the ids that are rendered, or undefined when none are. */
export function describedBy(
  ...ids: (string | false | undefined)[]
): string | undefined {
  return ids.filter(Boolean).join(" ") || undefined;
}

export function FieldErrors({ id, errors }: { id: string; errors: unknown[] }) {
  const messages = fieldErrorMessages(errors);

  if (messages.length === 0) {
    return null;
  }

  return (
    <p id={id} role="alert" className="text-destructive text-sm">
      {messages[0]}
    </p>
  );
}
