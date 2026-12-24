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
import { Alert, Box, Button, Dialog, Typography } from "@rd/ui";
import type { GetAdminOnboardingConfigV1DiffApiResponse } from "../api/generated-api";
import { useSubmission } from "../forms";

function valueText(value: unknown) {
  return value === undefined ? "—" : JSON.stringify(value);
}

export function PublishDialog({
  version,
  diff,
  loading,
  error,
  close,
  publish,
}: {
  version: number;
  diff?: GetAdminOnboardingConfigV1DiffApiResponse;
  loading: boolean;
  error: boolean;
  close: () => void;
  publish: (diff: GetAdminOnboardingConfigV1DiffApiResponse) => Promise<void>;
}) {
  const submission = useSubmission();
  return (
    <Dialog
      open
      testId="admin-onboarding-publish-dialog"
      fullWidth
      maxWidth="md"
      onClose={submission.busy ? undefined : close}
      aria-labelledby="publish-config-title"
    >
      <DialogTitle id="publish-config-title">Publish version {version}?</DialogTitle>
      <DialogContent dividers>
        {submission.error && <Alert severity="error">{submission.error.text}</Alert>}
        {loading ? (
          <Typography role="status">Loading changes…</Typography>
        ) : error || !diff ? (
          <Alert severity="error">Could not load the changes.</Alert>
        ) : (
          <>
            <Typography variant="body2">
              {diff.fromVersion === null
                ? "First published version"
                : `Compared with published version ${diff.fromVersion}`}
            </Typography>
            {diff.changes.length === 0 ? (
              <Typography>No configuration changes.</Typography>
            ) : (
              <Box sx={{ overflow: "auto" }}>
                <Table
                  size="small"
                  data-testid="admin-onboarding-diff-table"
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
      </DialogContent>
      <DialogActions>
        <Button testId="admin-onboarding-publish-cancel" onClick={close} disabled={submission.busy}>
          Cancel
        </Button>
        <Button
          testId="admin-onboarding-publish-confirm"
          variant="contained"
          disabled={!diff || error || loading || submission.busy}
          onClick={() => diff && void submission.run(() => publish(diff))}
        >
          Publish
        </Button>
      </DialogActions>
    </Dialog>
  );
}
