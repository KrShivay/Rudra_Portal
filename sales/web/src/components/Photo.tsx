import { useEffect, useState } from "react";
import { Box } from "@mui/material";
import { Button } from "@rd/ui";
import type { SalesError } from "../api";
import type { Messages } from "../messages";
import { LoadingState, ErrorState } from "./States";

export function Photo({
  id,
  load,
  testId,
  alt,
  m,
  showLabel,
  onDemand = false,
}: {
  id: string;
  load: (id: string) => Promise<Blob>;
  testId: string;
  alt: string;
  m: Messages;
  showLabel?: string;
  onDemand?: boolean;
}) {
  const [attempt, setAttempt] = useState(onDemand ? 0 : 1);
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<SalesError>();
  useEffect(() => {
    if (!attempt) return;
    let active = true;
    let objectUrl: string | undefined;
    setError(undefined);
    setUrl(undefined);
    void load(id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err: SalesError) => {
        if (active) setError(err);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, load, attempt]);
  if (!attempt)
    return (
      <Button testId={`${testId}-show`} sx={{ minHeight: 44 }} onClick={() => setAttempt(1)}>
        {showLabel ?? m.joiners.showPhoto}
      </Button>
    );
  if (error)
    return (
      <ErrorState
        m={m}
        testId={`${testId}-error`}
        retryTestId={`${testId}-retry`}
        error={error}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  if (!url) return <LoadingState testId={`${testId}-loading`} m={m} />;
  return (
    <Box
      component="img"
      src={url}
      alt={alt}
      data-testid={testId}
      sx={{ maxWidth: "100%", maxHeight: 360, objectFit: "contain", borderRadius: 1 }}
    />
  );
}
