import { useId, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { describedBy, FieldErrors } from "./field-errors";
import { useFieldContext } from "./form-context";

type TextFieldProps = {
  label: string;
  description?: string;
} & Omit<
  ComponentProps<typeof Input>,
  "value" | "onChange" | "onBlur" | "name" | "id"
>;

export function TextField({
  label,
  description,
  ...inputProps
}: TextFieldProps) {
  const field = useFieldContext<string>();
  const errors = field.state.meta.isTouched ? field.state.meta.errors : [];
  // Unique per instance: two forms on one page may both have e.g. "currentPassword".
  const id = useId();

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={field.name}
        value={field.state.value}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy(
          description && `${id}-description`,
          errors.length > 0 && `${id}-error`,
        )}
        {...inputProps}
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

export function PasswordField(props: Omit<TextFieldProps, "type">) {
  return (
    <TextField type="password" autoComplete="current-password" {...props} />
  );
}
