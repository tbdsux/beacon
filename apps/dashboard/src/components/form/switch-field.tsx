import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { describedBy, FieldErrors } from "./field-errors";
import { useFieldContext } from "./form-context";

export function SwitchField({
  label,
  description,
}: {
  label: string;
  description?: string;
}) {
  const field = useFieldContext<boolean>();
  const errors = field.state.meta.isTouched ? field.state.meta.errors : [];
  const id = useId();

  return (
    <div className="grid gap-2">
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <Label htmlFor={id}>{label}</Label>
          {description && (
            <p
              id={`${id}-description`}
              className="text-muted-foreground text-xs"
            >
              {description}
            </p>
          )}
        </div>
        <Switch
          id={id}
          checked={field.state.value}
          onCheckedChange={(checked) => field.handleChange(checked)}
          onBlur={field.handleBlur}
          aria-invalid={errors.length > 0}
          aria-describedby={describedBy(
            description && `${id}-description`,
            errors.length > 0 && `${id}-error`,
          )}
        />
      </div>
      <FieldErrors id={`${id}-error`} errors={errors} />
    </div>
  );
}
