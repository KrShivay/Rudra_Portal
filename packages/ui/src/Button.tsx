import { forwardRef } from "react";
import { Button as MuiButton, type ButtonProps } from "@mui/material";
import type { ButtonTypeMap } from "@mui/material/Button";
import type { ExtendButtonBase } from "@mui/material/ButtonBase";

type TestIdProps = { testId?: string; "data-testid"?: string };

export const Button = forwardRef<HTMLButtonElement, ButtonProps<"button", TestIdProps>>(
  function Button({ testId, "data-testid": legacyTestId, ...props }, ref) {
    return <MuiButton {...props} ref={ref} data-testid={testId ?? legacyTestId} />;
  },
) as ExtendButtonBase<ButtonTypeMap<TestIdProps>>;
