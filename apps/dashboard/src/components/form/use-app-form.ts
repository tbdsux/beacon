import { createFormHook } from "@tanstack/react-form";
import { fieldContext, formContext } from "./form-context";
import { ListField } from "./list-field";
import { SelectField } from "./select-field";
import { SubmitButton } from "./submit-button";
import { SwitchField } from "./switch-field";
import { PasswordField, TextField } from "./text-field";

export const { useAppForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
    PasswordField,
    SelectField,
    SwitchField,
    ListField,
  },
  formComponents: { SubmitButton },
});
