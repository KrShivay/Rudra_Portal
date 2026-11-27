import { useState } from "react";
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
import { Button, NoticeList, PageHeader, Stack, StatusBadge, Typography } from "@rd/ui";
import {
  api,
  useGetV1BannersQuery,
  useGetV1NoticesQuery,
  type GetV1BannersApiResponse,
  type GetV1NoticesApiResponse,
  type PostV1NoticesApiArg,
} from "./api/generated-api";
import { activeFilters, CopyableId, LocalAdminTable } from "./AdminTable";
import { ActionDialog, field } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

type Item = GetV1NoticesApiResponse[number] | GetV1BannersApiResponse[number];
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
function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 23);
}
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
  const banner = kind === "banners";
  const banners = useGetV1BannersQuery(undefined, { skip: !banner });
  const notices = useGetV1NoticesQuery(undefined, { skip: banner });
  const query = banner ? banners : notices;
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);
  const prior = action && "item" in action ? action.item : undefined;
  const create = banner ? m.createBanner : m.createNotice;
  const edit = banner ? m.editBanner : m.editNotice;

  async function save(data: FormData) {
    if (!action) return;
    const options = { track: false };
    if (action.kind === "delete") {
      const { id } = action.item;
      await dispatch(
        (banner ? api.endpoints.deleteV1BannersById : api.endpoints.deleteV1NoticesById).initiate(
          { id },
          options,
        ),
      ).unwrap();
    } else {
      const { common, linkRoute, sortOrder, severity } = parseContent(data, banner);
      if (banner) {
        const body = { ...common, linkRoute, sortOrder };
        if (action.kind === "create")
          await dispatch(api.endpoints.postV1Banners.initiate({ body }, options)).unwrap();
        else
          await dispatch(
            api.endpoints.patchV1BannersById.initiate({ id: action.item.id, body }, options),
          ).unwrap();
      } else {
        const body: PostV1NoticesApiArg["body"] = { ...common, severity };
        if (action.kind === "create")
          await dispatch(api.endpoints.postV1Notices.initiate({ body }, options)).unwrap();
        else
          await dispatch(
            api.endpoints.patchV1NoticesById.initiate({ id: action.item.id, body }, options),
          ).unwrap();
      }
    }
    close();
    void query.refetch();
  }

  return (
    <Stack spacing={2}>
      <PageHeader
        title={m[kind]}
        actions={
          <Button variant="contained" onClick={() => setAction({ kind: "create" })}>
            {create}
          </Button>
        }
      />
      <LocalAdminTable<Item>
        title={m[kind]}
        columns={[
          m.title,
          m.startsAt,
          m.endsAt,
          banner ? { label: m.sortOrder, numeric: true } : m.severity,
          m.status,
          "ID",
          m.actions,
        ]}
        rows={query.data}
        query={query}
        loading={query.isLoading}
        empty={query.data && (banner ? m.noBanners : m.noNotices)}
        statuses={activeFilters}
        getStatus={(item) => (item.active ? "active" : "inactive")}
        getSearchText={(item) =>
          [item.title, item.body, item.id, "linkRoute" in item && item.linkRoute].join(" ")
        }
        renderRow={(item) => (
          <TableRow key={item.id} hover>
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
            <TableCell>{new Date(item.startsAt).toLocaleString()}</TableCell>
            <TableCell>
              {item.endsAt ? new Date(item.endsAt).toLocaleString() : m.noDecision}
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
                label={item.active ? m.active : m.inactive}
              />
            </TableCell>
            <TableCell>
              <CopyableId value={item.id} label={banner ? "banner ID" : "notice ID"} />
            </TableCell>
            <TableCell>
              <Stack direction="row">
                <Button onClick={() => setAction({ kind: "edit", item })}>{m.edit}</Button>
                <Button onClick={() => setAction({ kind: "delete", item })} color="error">
                  {m.delete}
                </Button>
              </Stack>
            </TableCell>
          </TableRow>
        )}
      />
      {action && (
        <ActionDialog
          twoColumns={action.kind !== "delete"}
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
        sx={{ gridColumn: "1 / -1" }}
        {...errors("body")}
      />
      <TextField
        name="startsAt"
        label={m.startsAt}
        required
        type="datetime-local"
        inputProps={{ step: "any" }}
        InputLabelProps={{ shrink: true }}
        defaultValue={prior ? localDate(prior.startsAt) : ""}
        {...errors("startsAt")}
      />
      <TextField
        name="endsAt"
        label={m.endsAt}
        type="datetime-local"
        inputProps={{ step: "any" }}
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
            {...errors("linkRoute")}
          />
          <TextField
            name="sortOrder"
            label={m.sortOrder}
            type="number"
            required
            defaultValue={prior && "sortOrder" in prior ? prior.sortOrder : ""}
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
            <MenuItem key={value} value={value}>
              {m.severities[value]}
            </MenuItem>
          ))}
        </TextField>
      )}
      <FormControlLabel
        control={<Checkbox name="active" defaultChecked={prior?.active ?? true} />}
        label={m.active}
      />
    </>
  );
}
