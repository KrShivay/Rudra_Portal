import { useState } from "react";
import { TableCell, TableRow } from "@mui/material";
import {
  Alert,
  Button,
  DataTable,
  DetailDrawer,
  formatDateTime,
  PageHeader,
  PaginationBar,
  Stack,
  Typography,
} from "@rd/ui";
import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";
import { can } from "../roles/access";
import { salesApi } from "./api";
import { problem } from "./common";
import OverdueImport from "./overdue-import";
import { useOverdueMessages } from "./overdue-messages";

function QueryState({ id, error, retry }: { id: string; error: unknown; retry: () => void }) {
  const m = useOverdueMessages();
  if (!error)
    return (
      <Typography role="status" data-testid={id + "-loading"}>
        {m.loading}
      </Typography>
    );
  const code = Object.values(problem(error).fieldErrors)[0];
  return (
    <Alert
      severity="error"
      data-testid={id + "-error"}
      action={
        <Button testId={id + "-retry"} onClick={retry}>
          {m.retry}
        </Button>
      }
    >
      {code ? m.fieldMessage(code) : m.importRequestError}
    </Alert>
  );
}

function BatchDetail({ id, close }: { id: string; close: () => void }) {
  const m = useOverdueMessages();
  const query = salesApi.useGetAdminOverdueBatchQuery({ id }, { refetchOnMountOrArgChange: true });
  const batch = query.currentData;
  return (
    <DetailDrawer open onClose={close} title={m.batch} closeLabel={m.close}>
      <Stack spacing={2} data-testid="admin-overdue-detail" sx={{ overflowWrap: "anywhere" }}>
        {query.isError || !batch ? (
          <QueryState id="admin-overdue-detail" error={query.error} retry={query.refetch} />
        ) : (
          <>
            <Typography>
              {m.asOf} · {m.date(batch)}
            </Typography>
            <Typography>{m.counts(batch)}</Typography>
            <Typography>{m.warnings(batch.warningCount)}</Typography>
            <Typography>
              {m.uploadedAt} · {formatDateTime(batch.createdAt)}
            </Typography>
            <Typography>
              {m.reason} · {batch.reason}
            </Typography>
          </>
        )}
      </Stack>
    </DetailDrawer>
  );
}

function Batches() {
  const m = useOverdueMessages();
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const list = salesApi.useListAdminOverdueBatchesQuery(
    { cursor: cursors.at(-1), limit: 25 },
    { refetchOnMountOrArgChange: true },
  );
  const data = list.currentData;
  return (
    <Stack spacing={1} data-testid="admin-overdue-batches">
      <Typography variant="h6" component="h2">
        {m.batches}
      </Typography>
      {list.isError || !data ? (
        <QueryState id="admin-overdue-batches" error={list.error} retry={list.refetch} />
      ) : data.items.length === 0 ? (
        <Typography role="status" data-testid="admin-overdue-batches-empty">
          {m.noBatches}
        </Typography>
      ) : (
        <DataTable
          mobileCards
          title={m.batches}
          testId="admin-overdue-table"
          columns={[m.asOf, m.changes, m.uploadedAt, ""].map((label) => ({
            label,
            mobileLabel: label,
          }))}
        >
          {data.items.map((item, index) => (
            <TableRow key={item.id} data-testid={"admin-overdue-row-" + index}>
              <TableCell>{m.date(item)}</TableCell>
              <TableCell data-wide>{m.counts(item)}</TableCell>
              <TableCell>{formatDateTime(item.createdAt)}</TableCell>
              <TableCell>
                <Button
                  testId={"admin-overdue-details-" + index}
                  onClick={() => setSelected(item.id)}
                >
                  {m.details}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </DataTable>
      )}
      {(cursors.length > 0 || data?.nextCursor) && (
        <PaginationBar
          testId="admin-overdue-pagination"
          label={m.batches}
          previousLabel={m.previousPage}
          nextLabel={m.nextPage}
          page={cursors.length}
          rowsPerPage={25}
          rangeLabel={m.page(cursors.length + 1)}
          hasPrevious={cursors.length > 0}
          hasNext={Boolean(data?.nextCursor) && !list.isError}
          onPageChange={(page) =>
            setCursors(
              page > cursors.length && data?.nextCursor
                ? [...cursors, data.nextCursor]
                : cursors.slice(0, page),
            )
          }
        />
      )}
      {selected && <BatchDetail id={selected} close={() => setSelected(undefined)} />}
    </Stack>
  );
}

export default function OverduePage({ profile }: { profile: Profile }) {
  const m = useOverdueMessages();
  const [revision, setRevision] = useState(0);
  return (
    <Stack spacing={2} data-testid="admin-overdue" sx={{ minWidth: 0 }}>
      <PageHeader title={m.overdue} />
      {can(profile, "admin.overdue.manage") && (
        <OverdueImport saved={() => setRevision((value) => value + 1)} />
      )}
      <Batches key={revision} />
    </Stack>
  );
}
