import { useEffect, useId, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { Skeleton, TextField } from "@mui/material";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import {
  downloadFile,
  downloadTypes,
  useListDownloadsQuery,
  type createApiStore,
  type ListDownloadsApiResponse,
} from "@rd/api-client";
import {
  Alert,
  Box,
  Button,
  downloadBlob,
  DownloadOutlined,
  PageHeader,
  Panel,
  Paper,
  SegmentedTabs,
  Stack,
  Typography,
} from "@rd/ui";

type Item = ListDownloadsApiResponse["groups"][number]["items"][number];
type ContentType = Item["contentType"];
const fileError = "Unable to download this file. Try again.";

function formatSize(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
}

function DownloadRow({ item }: { item: Item }) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const request = useRef<AbortController>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => request.current?.abort(), []);

  async function saveFile() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      const blob = await dispatch(downloadFile(item.id, controller));
      if (controller.signal.aborted) return;
      const extension = downloadTypes[blob.type as ContentType].toLowerCase();
      const name = item.title.replace(/[^\p{L}\p{N} _-]+/gu, "-").trim();
      downloadBlob(blob, `${name || "download"}.${extension}`);
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
      }
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <Stack component="li" spacing={1} sx={{ p: 1.5, borderBottom: 1, borderColor: "divider" }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        alignItems={{ xs: "stretch", sm: "center" }}
        gap={1}
      >
        <Stack direction="row" gap={1.5} sx={{ flex: 1, minWidth: 0 }}>
          <InsertDriveFileOutlined aria-hidden sx={{ color: "var(--rd-fx-muted)" }} />
          <Stack sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
            <Typography fontWeight={600}>{item.title}</Typography>
            {item.description && (
              <Typography variant="body2" color="text.secondary">
                {item.description}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary">
              {downloadTypes[item.contentType]} · {formatSize(item.size)}
            </Typography>
          </Stack>
        </Stack>
        <Button
          data-testid="downloads-save"
          variant="outlined"
          aria-label={`Download ${item.title}`}
          startIcon={<DownloadOutlined />}
          disabled={busy}
          onClick={() => void saveFile()}
        >
          {busy ? "Downloading…" : "Download"}
        </Button>
      </Stack>
      {failed && <Alert severity="error">{fileError}</Alert>}
    </Stack>
  );
}

export function Component() {
  const query = useListDownloadsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const tabsId = useId();
  const panelId = `${tabsId}-panel`;
  const groups = query.data?.groups ?? [];
  const categories = ["", ...groups.map((group) => group.category)];
  const selected = categories.includes(category) ? category : "";
  const term = search.trim().toLowerCase();
  const visible = groups
    .filter((group) => !selected || selected === group.category)
    .map(({ category, items }) => ({
      category,
      items: items.filter(({ title, description, service, contentType }) =>
        [title, description, service, category, downloadTypes[contentType]].some((value) =>
          value?.toLowerCase().includes(term),
        ),
      ),
    }))
    .filter(({ items }) => items.length);

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <PageHeader title="Downloads" />
      {query.isLoading && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack role="status" aria-label="Loading downloads" spacing={1}>
            <Skeleton height={42} />
            <Skeleton height={42} />
          </Stack>
        </Paper>
      )}
      {query.isError && (
        <Alert
          severity="error"
          action={
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button onClick={() => void query.refetch()}>Retry</Button>
          }
        >
          Unable to load downloads.
        </Alert>
      )}
      {query.isSuccess && (
        <>
          {groups.length > 0 && (
            <Stack spacing={1} sx={{ minWidth: 0 }}>
              <TextField
                data-testid="downloads-search"
                label="Search downloads"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                size="small"
                autoComplete="off"
                sx={{ width: { xs: "100%", sm: 320 } }}
              />
              <SegmentedTabs
                testId="downloads-categories"
                revealOptions
                label="Download category"
                value={selected}
                onChange={setCategory}
                tabs={categories.map((value, index) => ({
                  value,
                  label: value || "All categories",
                  id: `${tabsId}-${index}`,
                  panelId,
                }))}
              />
            </Stack>
          )}
          <Stack
            spacing={2}
            id={panelId}
            role={groups.length ? "tabpanel" : undefined}
            aria-labelledby={
              groups.length ? `${tabsId}-${categories.indexOf(selected)}` : undefined
            }
          >
            {visible.map(({ category, items }) => (
              <Panel title={category} key={category} dense>
                <Box
                  component="ul"
                  sx={{ listStyle: "none", m: 0, p: 0, "& > :last-child": { borderBottom: 0 } }}
                >
                  {items.map((item) => (
                    <DownloadRow key={item.id} item={item} />
                  ))}
                </Box>
              </Panel>
            ))}
            {!visible.length && (
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography role="status" color="text.secondary">
                  {groups.length ? "No downloads match your search." : "No downloads available."}
                </Typography>
              </Paper>
            )}
          </Stack>
        </>
      )}
    </Stack>
  );
}
