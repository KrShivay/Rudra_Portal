import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import requireTestId from "../eslint-rules/require-test-id.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("rd/require-test-id", requireTestId, {
  valid: [
    'import { Button } from "@mui/material"; <Button data-testid="dmt-submit" />;',
    'import { SensitiveInput } from "@rd/ui"; <SensitiveInput testId="dmt-pin-input" />;',
    'import IconButton from "@mui/material/IconButton"; <IconButton {...props} />;',
    'import { Button } from "./custom"; <Button />;',
    'import { Button } from "@mui/material"; function Form(Button) { return <Button />; }',
    '<button data-testid="dmt-submit" />;',
  ],
  invalid: [
    'import { Button } from "@mui/material"; <Button />;',
    'import { IconButton as Close } from "@mui/material"; <Close />;',
    'import Submit from "@mui/material/Button"; <Submit />;',
    'import { default as Submit } from "@mui/material/Button"; <Submit />;',
    'import * as Mui from "@mui/material"; <Mui.MenuItem />;',
    'import { SearchSelect as Picker } from "@rd/ui"; <Picker />;',
    "<input />;",
  ].map((code) => ({ code, errors: [{ messageId: "missingId" }] })),
});
