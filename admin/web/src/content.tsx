import { useId, useState } from "react";
import {
  Checkbox,
  FormControlLabel,
  MenuItem,
  Box,
  Paper,
  TableCell,
  TableRow,
  TextField,
} from "@mui/material";
import {
  formatDateTime,
  statusLabel,
  Button,
  CopyableId,
  DataTable,
  DetailDrawer,
  KeyValueList,
  NoticeList,
  PageHeader,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
} from "@rd/ui";
import {
  api,
  useGetAdminBannersV1Query,
  useGetAdminNoticesV1Query,
  type GetAdminBannersV1ApiResponse,
  type GetAdminNoticesV1ApiResponse,
  type PostAdminNoticesV1ApiArg,
} from "./api/generated-api";
import { ActionDialog, field, toLocalDateInput } from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";
import { useAdminDispatch } from "./store";
import { activeFilters, useLocalTable } from "./table-helpers";

type Item = GetAdminNoticesV1ApiResponse[number] | GetAdminBannersV1ApiResponse[number];
type Action = { kind: "create" } | { kind: "edit" | "delete"; item: Item };
const severityStatus = { info: "info", warning: "pending", critical: "failed" } as const;
const severities = ["info", "warning", "critical"] as const;
const fieldMessages = {
  title: m.titleError,
  body: m.bodyError,
  linkRoute: m.linkError,
  startsAt: m.startsError,
  endsAt: m.endsError,
  sortOrder: m.sortError,
  severity: m.invalidField,
};
const localDate = (value: string) => toLocalDateInput(value, 23);
function parseContent(data: FormData, banner: boolean) {
  const title = field(data, "title").trim();
  const body = field(data, "body").trim();
  const startsAt = new Date(field(data, "startsAt"));
  const ends = field(data, "endsAt");
  const endsAt = ends ? new Date(ends) : null;
  const linkRoute = field(data, "linkRoute").trim() || null;
  const sort = field(data, "sortOrder");
  const sortOrder = Number(sort);
  const severity = severities.find((value) => value === field(data, "severity"));
  const invalidFields = [
    !title || title.length > 80 ? "title" : null,
    !body || body.length > 500 ? "body" : null,
    !Number.isFinite(startsAt.getTime()) ? "startsAt" : null,
    endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) ? "endsAt" : null,
    banner && linkRoute && !/^\/(?!\/)[a-z0-9/_-]*$/.test(linkRoute) ? "linkRoute" : null,
    banner &&
    (!sort || !Number.isInteger(sortOrder) || sortOrder < -2147483648 || sortOrder > 2147483647)
      ? "sortOrder"
      : null,
    !banner && !severity ? "severity" : null,
  ].filter(Boolean);
  if (invalidFields.length) throw { data: { code: "VALIDATION_ERROR", invalidFields } };
  return {
    common: {
      title,
      body,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt?.toISOString() ?? null,
      active: data.has("active"),
    },
    linkRoute,
    sortOrder,
    severity: severity ?? "info",
  };
}

function ContentPreview({
  title,
  body,
  severity,
  linkRoute,
}: {
  title: string;
  body: string;
  severity?: (typeof severities)[number];
  linkRoute?: string | null;
}) {
  if (severity) {
    const labels = { info: "Information", warning: "Warning", critical: "Critical notice" };
    return (
      <NoticeList
        items={[{ id: "preview", title, body, severity, label: labels[severity], unread: false }]}
      />
    );
  }
  return (
    <Paper
      variant="outlined"
      sx={{
        display: "flex",
        alignItems: { xs: "start", sm: "center" },
        justifyContent: "space-between",
        flexDirection: { xs: "column", sm: "row" },
        gap: 1,
        px: 2,
        py: 1,
        borderInlineStart: (theme) => `3px solid ${theme.palette.secondary.main}`,
      }}
    >
      <Box>
        <Typography component="h3" variant="body2" fontWeight={700}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {body}
        </Typography>
      </Box>
      {linkRoute && !linkRoute.startsWith("//") && (
        <Typography
          variant="body2"
          fontWeight={700}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: 44,
            flexShrink: 0,
            color: "primary.main",
          }}
        >
          {linkRoute === "/statement" || linkRoute === "#recent-transactions"
            ? "Review transactions"
            : "Read more"}
        </Typography>
      )}
    </Paper>
  );
}

export function Content({ kind }: { kind: "banners" | "notices" }) {
  const searchId = useId();
  const banner = kind === "banners";
  const banners = useGetAdminBannersV1Query(undefined, { skip: !banner });
  const notices = useGetAdminNoticesV1Query(undefined, { skip: banner });
  const query = banner ? banners : notices;
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<Action>();
  const [selectedId, setSelectedId] = useState<string>();
  const close = () => setAction(undefined);
  const prior = action && "item" in action ? action.item : undefined;
  const create = banner ? m.createBanner : m.createNotice;
  const edit = banner ? m.editBanner : m.editNotice;

  const table = useLocalTable<Item>({
    rows: query.data,
    getStatus: (item) => (item.active ? "active" : "inactive"),
    getSearchText: (item) =>
      [item.title, item.body, item.id, "linkRoute" in item && item.linkRoute].join(" "),
    testId: `admin-${kind}-table`,
  });

  const selectedIndex = selectedId ? table.matches.findIndex((item) => item.id === selectedId) : -1;
  const selectedItem =
    selectedId !== undefined ? query.data?.find((item) => item.id === selectedId) : undefined;

  async function save(data: FormData) {
    if (!action) return;
    const options = { track: false };
    if (action.kind === "delete") {
      const { id } = action.item;
      await dispatch(
        (banner
          ? api.endpoints.deleteAdminBannersV1ById
          : api.endpoints.deleteAdminNoticesV1ById
        ).initiate({ id }, options),
      ).unwrap();
    } else {
      const { common, linkRoute, sortOrder, severity } = parseContent(data, banner);
      if (banner) {
        const body = { ...common, linkRoute, sortOrder };
        if (action.kind === "create")
          await dispatch(api.endpoints.postAdminBannersV1.initiate({ body }, options)).unwrap();
        else
          await dispatch(
            api.endpoints.patchAdminBannersV1ById.initiate({ id: action.item.id, body }, options),
          ).unwrap();
      } else {
        const body: PostAdminNoticesV1ApiArg["body"] = { ...common, severity };
        if (action.kind === "create")
          await dispatch(api.endpoints.postAdminNoticesV1.initiate({ body }, options)).unwrap();
        else
          await dispatch(
            api.endpoints.patchAdminNoticesV1ById.initiate({ id: action.item.id, body }, options),
          ).unwrap();
      }
    }
    close();
    void query.refetch();
    const label = banner ? "Banner" : "Notice";
    const verb =
      action.kind === "delete" ? "deleted" : action.kind === "create" ? "created" : "updated";
    showOutcome({
      severity: "success",
      title: `${label} ${verb}`,
      message: `${label} ${verb} successfully.`,
    });
  }

  return (
    <Stack spacing={2} data-testid={`admin-${kind}-screen`}>
      <PageHeader
        title={m[kind]}
        actions={
          <Button
            variant="contained"
            testId={`admin-${kind}-create`}
            onClick={() => setAction({ kind: "create" })}
          >
            {create}
          </Button>
        }
      />
      <DataTable
        title={m[kind]}
        testId={`admin-${kind}-table`}
        columns={[
          m.title,
          m.startsAt,
          m.endsAt,
          banner ? { label: m.sortOrder, numeric: true } : m.severity,
          m.status,
          "ID",
          m.actions,
        ]}
        showCompactToggle
        loading={query.isLoading}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={m.retry}
        empty={
          table.matches.length === 0
            ? query.data?.length
              ? "No results match these filters."
              : query.data
                ? banner
                  ? m.noBanners
                  : m.noNotices
                : undefined
            : undefined
        }
        emptyDescription={
          query.data?.length
            ? "Change or clear the filters to see more results."
            : banner
              ? "Create a banner to highlight an update."
              : "Create a notice to share an update."
        }
        emptyAction={
          query.data?.length && table.hasActiveFilters ? (
            <Button
              data-testid="admin-content-clear-filters"
              size="small"
              variant="outlined"
              onClick={table.clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: `Filter ${m[kind].toLowerCase()}`,
          testId: "content-filters",
          hasActiveFilters: table.hasActiveFilters,
          onClear: table.clearFilters,
          children: (
            <>
              <TextField
                data-testid="admin-content-search-field"
                id={searchId}
                label={m.search}
                type="search"
                size="small"
                inputProps={{ "data-testid": `admin-${kind}-search-input` }}
                value={table.term}
                onChange={(event) => table.setTerm(event.target.value)}
                sx={{ minWidth: { sm: 240 }, width: { xs: "100%", sm: 280 } }}
              />
              <StatusFilters
                options={activeFilters}
                value={table.status}
                onChange={table.setStatus}
              />
            </>
          ),
        }}
        pagination={table.pagination}
      >
        {table.pagedRows.map((item) => (
          <TableRow
            key={item.id}
            hover
            selected={item.id === selectedId}
            onClick={(event) => {
              if (!(event.target instanceof Element && event.target.closest("button"))) {
                setSelectedId(item.id);
              }
            }}
            sx={{ cursor: "pointer" }}
          >
            <TableCell component="th" scope="row" sx={{ minWidth: 200, overflowWrap: "anywhere" }}>
              <ContentPreview
                title={item.title}
                body={item.body}
                severity={"severity" in item ? item.severity : undefined}
                linkRoute={"linkRoute" in item ? item.linkRoute : undefined}
              />
              {"linkRoute" in item && item.linkRoute && (
                <Typography variant="body2" color="text.secondary">
                  {item.linkRoute}
                </Typography>
              )}
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{formatDateTime(item.startsAt)}</TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>
              {item.endsAt ? formatDateTime(item.endsAt) : m.noDecision}
            </TableCell>
            {"severity" in item ? (
              <TableCell>
                <StatusBadge
                  status={severityStatus[item.severity]}
                  label={m.severities[item.severity]}
                />
              </TableCell>
            ) : (
              <TableCell align="right">{item.sortOrder}</TableCell>
            )}
            <TableCell>
              <StatusBadge
                status={item.active ? "success" : "neutral"}
                label={statusLabel(item.active ? "active" : "inactive")}
              />
            </TableCell>
            <TableCell>
              <CopyableId value={item.id} label={banner ? "banner ID" : "notice ID"} />
            </TableCell>
            <TableCell>
              <Stack direction="row" gap={0.5} sx={{ whiteSpace: "nowrap" }}>
                <Button
                  size="small"
                  testId={`admin-${kind}-edit-${item.id}`}
                  onClick={() => setAction({ kind: "edit", item })}
                >
                  {m.edit}
                </Button>
                <Button
                  size="small"
                  testId={`admin-${kind}-delete-${item.id}`}
                  onClick={() => setAction({ kind: "delete", item })}
                  color="error"
                >
                  {m.delete}
                </Button>
              </Stack>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>

      <DetailDrawer
        open={Boolean(selectedItem)}
        onClose={() => setSelectedId(undefined)}
        title={selectedItem?.title ?? m[kind]}
        status={
          selectedItem && (
            <StatusBadge
              status={selectedItem.active ? "success" : "neutral"}
              label={statusLabel(selectedItem.active ? "active" : "inactive")}
            />
          )
        }
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < table.matches.length - 1}
        onPrev={
          selectedIndex > 0 ? () => setSelectedId(table.matches[selectedIndex - 1].id) : undefined
        }
        onNext={
          selectedIndex >= 0 && selectedIndex < table.matches.length - 1
            ? () => setSelectedId(table.matches[selectedIndex + 1].id)
            : undefined
        }
        footer={
          selectedItem && (
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button
                data-testid="admin-content-detail-edit"
                variant="outlined"
                onClick={() => setAction({ kind: "edit", item: selectedItem })}
              >
                {m.edit}
              </Button>
              <Button
                data-testid="admin-content-detail-delete"
                variant="outlined"
                color="error"
                onClick={() => setAction({ kind: "delete", item: selectedItem })}
              >
                {m.delete}
              </Button>
            </Stack>
          )
        }
      >
        {selectedItem && (
          <Stack spacing={2}>
            <ContentPreview
              title={selectedItem.title}
              body={selectedItem.body}
              severity={"severity" in selectedItem ? selectedItem.severity : undefined}
              linkRoute={"linkRoute" in selectedItem ? selectedItem.linkRoute : undefined}
            />
            <KeyValueList
              layout="grid"
              columns={1}
              rows={[
                {
                  label: "ID",
                  value: (
                    <Box component="code" sx={monoSx}>
                      {selectedItem.id}
                    </Box>
                  ),
                  copyText: selectedItem.id,
                },
                { label: m.startsAt, value: formatDateTime(selectedItem.startsAt) },
                {
                  label: m.endsAt,
                  value: selectedItem.endsAt ? formatDateTime(selectedItem.endsAt) : m.noDecision,
                },
                ...("severity" in selectedItem
                  ? [
                      {
                        label: m.severity,
                        value: (
                          <StatusBadge
                            status={severityStatus[selectedItem.severity]}
                            label={m.severities[selectedItem.severity]}
                          />
                        ),
                      },
                    ]
                  : [
                      {
                        label: m.linkRoute,
                        value: selectedItem.linkRoute ?? m.noDecision,
                      },
                      { label: m.sortOrder, value: selectedItem.sortOrder },
                    ]),
              ]}
            />
          </Stack>
        )}
      </DetailDrawer>
      {action && (
        <ActionDialog
          twoColumns={action.kind !== "delete"}
          testId={action.kind === "delete" ? `admin-${kind}-delete-dialog` : `admin-${kind}-dialog`}
          title={
            action.kind === "delete"
              ? m.confirmQuestion(m.delete)
              : action.kind === "edit"
                ? edit
                : create
          }
          close={close}
          submit={save}
          label={action.kind === "delete" ? m.delete : m.save}
          validate={false}
        >
          {(fields) =>
            action.kind === "delete" ? (
              <Typography>{action.item.title}</Typography>
            ) : (
              <ContentFields invalidFields={fields} banner={banner} prior={prior} />
            )
          }
        </ActionDialog>
      )}
    </Stack>
  );
}

function ContentFields({
  invalidFields,
  banner,
  prior,
}: {
  invalidFields: string[];
  banner: boolean;
  prior?: Item;
}) {
  const [title, setTitle] = useState(prior?.title ?? "");
  const [body, setBody] = useState(prior?.body ?? "");
  const [severity, setSeverity] = useState<(typeof severities)[number]>(
    prior && "severity" in prior ? prior.severity : "info",
  );
  const [linkRoute, setLinkRoute] = useState(
    prior && "linkRoute" in prior ? (prior.linkRoute ?? "") : "",
  );
  function errors(name: keyof typeof fieldMessages) {
    return invalidFields.includes(name) ? { error: true, helperText: fieldMessages[name] } : {};
  }
  return (
    <>
      <Box sx={{ gridColumn: "1 / -1" }}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Preview
        </Typography>
        <ContentPreview
          title={title}
          body={body}
          severity={banner ? undefined : severity}
          linkRoute={linkRoute}
        />
      </Box>
      <TextField
        name="title"
        label={m.title}
        required
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        inputProps={{ "data-testid": `admin-${banner ? "banners" : "notices"}-title` }}
        sx={{ gridColumn: "1 / -1" }}
        {...errors("title")}
      />
      <TextField
        name="body"
        label={m.body}
        required
        multiline
        minRows={3}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        inputProps={{ "data-testid": `admin-${banner ? "banners" : "notices"}-body` }}
        sx={{ gridColumn: "1 / -1" }}
        {...errors("body")}
      />
      <TextField
        name="startsAt"
        label={m.startsAt}
        required
        type="datetime-local"
        inputProps={{
          step: "any",
          "data-testid": `admin-${banner ? "banners" : "notices"}-starts-at`,
        }}
        InputLabelProps={{ shrink: true }}
        defaultValue={prior ? localDate(prior.startsAt) : ""}
        {...errors("startsAt")}
      />
      <TextField
        name="endsAt"
        label={m.endsAt}
        type="datetime-local"
        inputProps={{
          step: "any",
          "data-testid": `admin-${banner ? "banners" : "notices"}-ends-at`,
        }}
        InputLabelProps={{ shrink: true }}
        defaultValue={prior?.endsAt ? localDate(prior.endsAt) : ""}
        {...errors("endsAt")}
      />
      {banner ? (
        <>
          <TextField
            name="linkRoute"
            label={m.linkRoute}
            value={linkRoute}
            onChange={(event) => setLinkRoute(event.target.value)}
            inputProps={{ "data-testid": "admin-banners-link-route" }}
            {...errors("linkRoute")}
          />
          <TextField
            name="sortOrder"
            label={m.sortOrder}
            type="number"
            required
            defaultValue={prior && "sortOrder" in prior ? prior.sortOrder : ""}
            inputProps={{ "data-testid": "admin-banners-sort-order" }}
            {...errors("sortOrder")}
          />
        </>
      ) : (
        <TextField
          name="severity"
          label={m.severity}
          select
          value={severity}
          onChange={(event) => setSeverity(event.target.value as (typeof severities)[number])}
          {...errors("severity")}
        >
          {severities.map((value) => (
            <MenuItem data-testid={`admin-content-severity-${value}`} key={value} value={value}>
              {m.severities[value]}
            </MenuItem>
          ))}
        </TextField>
      )}
      <FormControlLabel
        control={
          <Checkbox
            data-testid="admin-content-active"
            name="active"
            defaultChecked={prior?.active ?? true}
          />
        }
        label={m.active}
      />
    </>
  );
}
