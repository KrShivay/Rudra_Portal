import { useState } from "react";
import { useAcceptProfileTermsMutation } from "@rd/api-client";
import { describeApiError, useLanguage, useSessionActions } from "@rd/platform";
import { Alert, Button, Link, Stack, Typography } from "@rd/ui";
import { legalPages } from "../support/links";
import { AuthFrame } from "./AuthFrame";
import { problemCode } from "./feedback";
import { messages as m, termsMessages } from "./messages";

/** Holds a signed-in agent until the current terms of use are accepted and recorded. */
export function TermsPage({
  version,
  updated,
  onChanged,
}: {
  version: string;
  updated: boolean;
  onChanged: () => void;
}) {
  const { language } = useLanguage();
  const copy = termsMessages[language];
  const { logout } = useSessionActions();
  const [accept, { isLoading }] = useAcceptProfileTermsMutation();
  const [error, setError] = useState<string>();

  async function submit() {
    setError(undefined);
    try {
      await accept({ body: { document: "terms", version } }).unwrap();
    } catch (failure) {
      setError(describeApiError(failure, language).message);
      // A newer version was published while this page was open.
      if (problemCode(failure) === "TERMS_VERSION_CHANGED") onChanged();
    }
  }

  return (
    <AuthFrame
      title={copy.title}
      description={updated ? copy.updated : copy.description}
      testId="terms-page"
    >
      <Stack spacing={2}>
        <Typography variant="body2">
          <Link
            href={legalPages.terms.path}
            target="_blank"
            rel="noopener"
            data-testid="terms-read"
          >
            {copy.read}
          </Link>
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {copy.version} {version}
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}
        <Button
          data-testid="terms-accept"
          variant="contained"
          disabled={isLoading}
          onClick={() => void submit()}
        >
          {copy.accept}
        </Button>
        <Button data-testid="terms-logout" onClick={() => void logout().catch(() => {})}>
          {m.logout}
        </Button>
      </Stack>
    </AuthFrame>
  );
}
