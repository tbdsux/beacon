import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { describedBy, FieldErrors } from "./field-errors";
import { useFieldContext } from "./form-context";

/** Edits a string[] as one entry per line. Pair with a schema that drops blank lines. */
export function ListField({
  label,
  description,
  placeholder,
}: {
  label: string;
  description?: string;
  placeholder?: string;
}) {
  const field = useFieldContext<string[]>();
  const errors = field.state.meta.isTouched ? field.state.meta.errors : [];
  const id = useId();

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        name={field.name}
        rows={3}
        className="font-mono text-xs"
        placeholder={placeholder}
        value={field.state.value.join("\n")}
        onBlur={field.handleBlur}
        onChange={(e) =>
          field.handleChange(
            e.target.value === ""
              ? []
              : e.target.value
                  .split("\n")
                  .map((v, i, all) => (i < all.length - 1 ? v.trim() : v)),
          )
        }
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy(
          description && `${id}-description`,
          errors.length > 0 && `${id}-error`,
        )}
      />
      {description && (
        <p id={`${id}-description`} className="text-muted-foreground text-xs">
          {description}
        </p>
      )}
      <FieldErrors id={`${id}-error`} errors={errors} />
    </div>
  );
}
