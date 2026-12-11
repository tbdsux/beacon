import { ViewOffSlashIcon, ViewIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import * as React from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Meter, MeterLabel, MeterValue } from "@/components/ui/meter";

function PasswordInput({
  ref,
  className,
  size,
  disabled,
  ...props
}: Omit<React.ComponentProps<typeof InputGroupInput>, "type">) {
  const [visible, setVisible] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useImperativeHandle(ref, () => inputRef.current!, []);

  // Hides the password again when its form is sent, so the browser doesn't
  // save it as a plain-text suggestion. The DOM changes now; a render is too late.
  React.useEffect(() => {
    const input = inputRef.current!;
    const form = input.form;

    if (!form) return;

    const hide = () => {
      input.type = "password";
      setVisible(false);
    };

    form.addEventListener("submit", hide);

    return () => form.removeEventListener("submit", hide);
  }, []);

  return (
    <InputGroup data-slot="password-input" size={size} className={className}>
      <InputGroupInput
        ref={inputRef}
        type={visible ? "text" : "password"}
        disabled={disabled}
        spellCheck={false}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label="Show password"
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible(!visible)}
        >
          {visible ? (
            <HugeiconsIcon
              icon={ViewOffSlashIcon}
              strokeWidth={2}
              aria-hidden="true"
            />
          ) : (
            <HugeiconsIcon icon={ViewIcon} strokeWidth={2} aria-hidden="true" />
          )}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

const strengthLabels = ["", "Weak", "Fair", "Good", "Strong"];

// A rough 0–4 score from length and character variety. It can't spot common
// passwords such as "Password1!"; check those on the server.
function getPasswordStrength(password: string) {
  if (!password) return 0;

  const score = [
    password.length >= 8,
    password.length >= 12,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z\d]/.test(password),
  ].filter(Boolean).length;

  // Under 8 characters is weak, however varied.
  return password.length < 8 ? 1 : Math.min(score, 4);
}

function PasswordStrength({
  value,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Meter>, "value" | "max" | "min"> & {
  /** The password to score. */
  value: string;
}) {
  const score = getPasswordStrength(value);

  return (
    <Meter
      data-slot="password-strength"
      data-strength={score}
      value={score}
      max={4}
      getAriaValueText={() => strengthLabels[score] || "No password"}
      className={cn(
        "data-[strength=1]:**:data-[slot=meter-indicator]:bg-destructive data-[strength=2]:**:data-[slot=meter-indicator]:bg-warning data-[strength=3]:**:data-[slot=meter-indicator]:bg-success data-[strength=4]:**:data-[slot=meter-indicator]:bg-success",
        className,
      )}
      {...props}
    >
      <MeterLabel>Password strength</MeterLabel>
      <MeterValue>{() => strengthLabels[score]}</MeterValue>
    </Meter>
  );
}

export { PasswordInput, PasswordStrength, getPasswordStrength };
