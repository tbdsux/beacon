import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { describedBy, FieldErrors } from "./field-errors";
import { useFieldContext } from "./form-context";

const EMPTY = "__empty__";

export function SelectField({
  label,
  options,
}: {
  label: string;
  options: { value: string; label: string }[];
}) {
  const field = useFieldContext<string>();
  const errors = field.state.meta.isTouched ? field.state.meta.errors : [];
  // Radix reads "" as "nothing selected", so an option whose value is "" needs a stand-in.
  const hasEmptyOption = options.some((o) => o.value === "");
  const value =
    field.state.value === "" && hasEmptyOption ? EMPTY : field.state.value;
  const id = useId();

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value}
        items={options.map((o) => ({
          value: o.value || EMPTY,
          label: o.label,
        }))}
        onValueChange={(v) => field.handleChange(!v || v === EMPTY ? "" : v)}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={errors.length > 0}
          aria-describedby={describedBy(errors.length > 0 && `${id}-error`)}
        >
          <SelectValue placeholder="Select…" />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value || EMPTY}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldErrors id={`${id}-error`} errors={errors} />
    </div>
  );
}
