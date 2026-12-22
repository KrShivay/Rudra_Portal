import {
  DialogActions,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@mui/material";
import type { ContrastIssue } from "@rd/server-kit/sdk-config";
import { Alert, Box, Button, Dialog, Stack, Typography, useLanguage } from "@rd/ui";
import type { DiffAdminSdkConfigsApiResponse } from "../api/generated-api";
import { useSubmission } from "../forms";
import { sdkConfigMessages } from "./messages";

function valueText(value: unknown) {
  return value === undefined ? "—" : JSON.stringify(value);
}

export function SdkPublishDialog({
  version,
  diff,
  contrastIssues,
  loading,
  error,
  close,
  publish,
}: {
  version: number;
  diff?: DiffAdminSdkConfigsApiResponse;
  contrastIssues: ContrastIssue[];
  loading: boolean;
  error: boolean;
  close: () => void;
  publish: (diff: DiffAdminSdkConfigsApiResponse) => Promise<void>;
}) {
  const { language } = useLanguage();
  const t = sdkConfigMessages[language];
  const submission = useSubmission();
  const hasContrastErrors = contrastIssues.some((issue) => issue.severity === "error");

  return (
    <Dialog
      open
      testId="admin-sdk-config-publish-dialog"
      fullWidth
      maxWidth="md"
      onClose={submission.busy ? undefined : close}
      aria-labelledby="sdk-publish-config-title"
    >
      <DialogTitle id="sdk-publish-config-title">{t.publishDialogTitle(version)}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {submission.error && <Alert severity="error">{submission.error.text}</Alert>}
          {hasContrastErrors && (
            <Alert severity="error" data-testid="admin-sdk-config-publish-contrast-error">
              {t.contrastBlocked} (
              {contrastIssues
                .map(
                  (i) =>
                    `${i.mode} ${i.backgroundRole}/${i.foregroundRole}: ${i.ratio} < ${i.required}`,
                )
                .join("; ")}
              )
            </Alert>
          )}
          {loading ? (
            <Typography role="status">{t.loadingChanges}</Typography>
          ) : error || !diff ? (
            <Alert severity="error">{t.loadChangesError}</Alert>
          ) : (
            <>
              <Typography variant="body2">
                {diff.fromVersion === null ? t.firstPublished : t.comparedWith(diff.fromVersion)}
              </Typography>
              {diff.changes.length === 0 ? (
                <Typography>{t.noChanges}</Typography>
              ) : (
                <Box sx={{ overflow: "auto" }}>
                  <Table
                    size="small"
                    data-testid="admin-sdk-config-diff-table"
                    aria-label="Configuration changes"
                    sx={{ tableLayout: "fixed", minWidth: 480 }}
                  >
                    <TableHead>
                      <TableRow>
                        <TableCell>Path</TableCell>
                        <TableCell>Before</TableCell>
                        <TableCell>After</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody
                      sx={{ "& td, & th": { overflowWrap: "anywhere", whiteSpace: "pre-wrap" } }}
                    >
                      {diff.changes.map(({ path, before, after }) => (
                        <TableRow key={path}>
                          <TableCell component="th" scope="row">
                            {path || "/"}
                          </TableCell>
                          <TableCell>{valueText(before)}</TableCell>
                          <TableCell>{valueText(after)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button testId="admin-sdk-config-publish-cancel" onClick={close} disabled={submission.busy}>
          Cancel
        </Button>
        <Button
          testId="admin-sdk-config-publish-confirm"
          variant="contained"
          disabled={!diff || error || loading || submission.busy || hasContrastErrors}
          onClick={() => diff && void submission.run(() => publish(diff))}
        >
          {t.publish}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
