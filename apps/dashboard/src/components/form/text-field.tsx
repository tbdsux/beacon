import { useId, type ChangeEvent, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PasswordInput,
  PasswordStrength,
} from "@/components/ui/password-input";
import { describedBy, FieldErrors } from "./field-errors";
import { useFieldContext } from "./form-context";

type TextFieldProps = {
  label: string;
  description?: string;
  /** Password fields only: show a strength meter, for where a new password is chosen. */
  strength?: boolean;
} & Omit<
  ComponentProps<typeof Input>,
  "value" | "onChange" | "onBlur" | "name" | "id"
>;

export function TextField({
  label,
  description,
  type,
  strength,
  ...inputProps
}: TextFieldProps) {
  const field = useFieldContext<string>();
  const errors = field.state.meta.isTouched ? field.state.meta.errors : [];
  // Unique per instance: two forms on one page may both have e.g. "currentPassword".
  const id = useId();
  const control = {
    id,
    name: field.name,
    value: field.state.value,
    onBlur: field.handleBlur,
    onChange: (e: ChangeEvent<HTMLInputElement>) =>
      field.handleChange(e.target.value),
    "aria-invalid": errors.length > 0,
    "aria-describedby": describedBy(
      description && `${id}-description`,
      errors.length > 0 && `${id}-error`,
    ),
    ...inputProps,
  };

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {/* Password fields get a show/hide toggle. */}
      {type === "password" ? (
        <PasswordInput {...control} />
      ) : (
        <Input type={type} {...control} />
      )}
      {strength && <PasswordStrength value={field.state.value} />}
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
