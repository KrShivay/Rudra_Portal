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
import type { DiffAdminI18NPacksApiResponse } from "../api/generated-api";
import { useSubmission } from "../forms";
import { messages as m } from "../messages";

export function I18nPublishDialog({
  namespace,
  locale,
  version,
  diff,
  loading,
  error,
  close,
  publish,
}: {
  namespace: string;
  locale: string;
  version: number;
  diff?: DiffAdminI18NPacksApiResponse;
  loading: boolean;
  error: boolean;
  close: () => void;
  publish: (diff: DiffAdminI18NPacksApiResponse) => Promise<void>;
}) {
  const submission = useSubmission();
  return (
    <Dialog
      open
      testId="admin-i18n-publish-dialog"
      fullWidth
      maxWidth="md"
      onClose={submission.busy ? undefined : close}
      aria-labelledby="publish-i18n-title"
    >
      <DialogTitle id="publish-i18n-title">
        {`${m.i18nPublish} ${namespace} (${locale}) v${version}?`}
      </DialogTitle>
      <DialogContent dividers>
        {submission.error && <Alert severity="error">{submission.error.text}</Alert>}
        {loading ? (
          <Typography role="status">{m.loading}</Typography>
        ) : error || !diff ? (
          <Alert severity="error">{m.i18nDiffLoadError}</Alert>
        ) : (
          <>
            <Typography variant="body2" sx={{ mb: 1.5 }}>
              {diff.fromVersion === null
                ? m.i18nFirstVersion
                : m.i18nComparedWith(diff.fromVersion)}
            </Typography>
            {diff.changes.length === 0 ? (
              <Typography>{m.i18nNoChanges}</Typography>
            ) : (
              <Box sx={{ overflow: "auto" }}>
                <Table
                  size="small"
                  aria-label="Translation changes"
                  sx={{ tableLayout: "fixed", minWidth: 480 }}
                >
                  <TableHead>
                    <TableRow>
                      <TableCell scope="col">{m.i18nKey}</TableCell>
                      <TableCell scope="col">Before</TableCell>
                      <TableCell scope="col">After</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody
                    sx={{ "& td, & th": { overflowWrap: "anywhere", whiteSpace: "pre-wrap" } }}
                  >
                    {diff.changes.map(({ key, before, after }) => (
                      <TableRow key={key}>
                        <TableCell component="th" scope="row">
                          {key}
                        </TableCell>
                        <TableCell>{before ?? "—"}</TableCell>
                        <TableCell>{after ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
        <Button testId="admin-i18n-publish-cancel" onClick={close} disabled={submission.busy}>
          {m.cancel}
        </Button>
        <Button
          testId="admin-i18n-publish-confirm"
          variant="contained"
          disabled={!diff || error || loading || submission.busy}
          onClick={() => diff && void submission.run(() => publish(diff))}
        >
          {m.i18nPublish}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
