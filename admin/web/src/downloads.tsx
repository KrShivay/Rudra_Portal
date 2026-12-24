import { useId, useState } from "react";
import { Checkbox, FormControlLabel, TableCell, TableRow, TextField } from "@mui/material";
import {
  Box,
  Button,
  CopyableId,
  DataTable,
  DetailDrawer,
  KeyValueList,
  PageHeader,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
  statusLabel,
} from "@rd/ui";
import {
  useDeleteAdminDownloadsV1ByIdMutation,
  useGetAdminDownloadsV1Query,
  usePatchAdminDownloadsV1ByIdMutation,
  usePostAdminDownloadsV1Mutation,
  type GetAdminDownloadsV1ApiResponse,
  type PostAdminDownloadsV1ApiArg,
} from "./api/generated-api";
import { ActionDialog, field } from "./forms";
import { describeError } from "./messages";
import { showOutcome } from "./outcome";
import { activeFilters, useLocalTable } from "./table-helpers";

type Item = GetAdminDownloadsV1ApiResponse[number];
type FileInput = PostAdminDownloadsV1ApiArg["body"]["file"];
const mimeTypes = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
} as const satisfies Record<string, FileInput["contentType"]>;
const fileHelp = "PDF, PNG, JPEG or ZIP. Maximum 750 KiB.";

function invalidFile() {
  return { data: { code: "VALIDATION_ERROR", invalidFields: ["file"] } };
}

async function encodeFile(file: File): Promise<FileInput> {
  const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  const contentType = mimeTypes[extension as keyof typeof mimeTypes];
  if (!Object.hasOwn(mimeTypes, extension) || !file.size || file.size > 750 * 1024)
    throw invalidFile();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(invalidFile());
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
  return { contentType, data };
}

function EditDownload({
  item,
  close,
  saved,
}: {
  item?: Item;
  close: () => void;
  saved: () => void;
}) {
  const [create] = usePostAdminDownloadsV1Mutation();
  const [update] = usePatchAdminDownloadsV1ByIdMutation();
  const [picked, setPicked] = useState<File>();

  async function submit(data: FormData) {
    const file = picked ? await encodeFile(picked) : undefined;
    const body = {
      title: field(data, "title"),
      category: field(data, "category"),
      service: field(data, "service").trim() || null,
      description: field(data, "description"),
      active: data.has("active"),
      sortOrder: Number(field(data, "sortOrder")),
    };
    if (item) {
      await update({ id: item.id, body: { ...body, ...(file && { file }) } }).unwrap();
      showOutcome({
        severity: "success",
        title: "Download updated",
        message: `Updated ${body.title}.`,
      });
    } else {
      if (!file) throw invalidFile();
      await create({ body: { ...body, file } }).unwrap();
      showOutcome({
        severity: "success",
        title: "Download added",
        message: `Added ${body.title}.`,
      });
    }
    saved();
  }

  return (
    <ActionDialog
      testId="admin-download-dialog"
      title={item ? "Edit download" : "Add download"}
      submit={submit}
      close={close}
    >
      {(invalid) => (
        <>
          <TextField
            data-testid="admin-download-title"
            label="Title"
            name="title"
            required
            defaultValue={item?.title}
            inputProps={{ maxLength: 120 }}
            error={invalid.includes("title")}
          />
          <TextField
            data-testid="admin-download-category"
            label="Category"
            name="category"
            required
            defaultValue={item?.category}
            inputProps={{ maxLength: 60 }}
            error={invalid.includes("category")}
          />
          <TextField
            data-testid="admin-download-service"
            label="Service entitlement"
            name="service"
            defaultValue={item?.service ?? ""}
            inputProps={{ maxLength: 80 }}
            error={invalid.includes("service")}
            helperText="Enter an entitlement code such as recharge or aeps. Leave blank for all agents."
          />
          <TextField
            data-testid="admin-download-description"
            label="Description"
            name="description"
            multiline
            minRows={2}
            defaultValue={item?.description}
            inputProps={{ maxLength: 500 }}
            error={invalid.includes("description")}
          />
          <TextField
            data-testid="admin-download-file"
            label={item ? "Replace file" : "File"}
            name="file"
            type="file"
            required={!item}
            InputLabelProps={{ shrink: true }}
            inputProps={{ accept: ".pdf,.png,.jpg,.jpeg,.zip" }}
            onChange={(event) => setPicked((event.target as HTMLInputElement).files?.[0])}
            error={invalid.includes("file")}
            helperText={invalid.includes("file") ? `Choose a valid file. ${fileHelp}` : fileHelp}
          />
          <TextField
            data-testid="admin-download-sort-order"
            label="Sort order"
            name="sortOrder"
            type="number"
            required
            defaultValue={item?.sortOrder ?? ""}
            inputProps={{ step: 1, min: -2147483648, max: 2147483647 }}
            error={invalid.includes("sortOrder")}
          />
          <FormControlLabel
            control={
              <Checkbox
                data-testid="admin-download-active"
                name="active"
                defaultChecked={item?.active ?? false}
              />
            }
            label="Active"
          />
        </>
      )}
    </ActionDialog>
  );
}

export function Downloads() {
  const searchId = useId();
  const query = useGetAdminDownloadsV1Query(undefined, { refetchOnMountOrArgChange: true });
  const [remove] = useDeleteAdminDownloadsV1ByIdMutation();
  const [editor, setEditor] = useState<{ item?: Item }>();
  const [deleting, setDeleting] = useState<Item>();
  const [selectedId, setSelectedId] = useState<string>();

  const table = useLocalTable<Item>({
    rows: query.data,
    getStatus: (row) => (row.active ? "active" : "inactive"),
    getSearchText: (row) => [row.title, row.category, row.service, row.description].join(" "),
    testId: "admin-downloads-table",
  });

  const selectedIndex = selectedId ? table.matches.findIndex((item) => item.id === selectedId) : -1;
  const selectedItem =
    selectedId !== undefined ? query.data?.find((item) => item.id === selectedId) : undefined;

  function saved() {
    setEditor(undefined);
    setDeleting(undefined);
    void query.refetch();
  }

  return (
    <Stack spacing={2} data-testid="admin-downloads-screen">
      <PageHeader
        title="Downloads"
        actions={
          <Button variant="contained" testId="admin-downloads-add" onClick={() => setEditor({})}>
            Add download
          </Button>
        }
      />
      <DataTable
        title="Downloads"
        testId="admin-downloads-table"
        columns={[
          "Title",
          "Category",
          "Service",
          "Status",
          { label: "Sort order", numeric: true },
          "ID",
          "Actions",
        ]}
        showCompactToggle
        loading={query.isLoading}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel="Retry"
        empty={
          table.matches.length === 0
            ? query.data?.length
              ? "No results match these filters."
              : query.data
                ? "No downloads yet."
                : undefined
            : undefined
        }
        emptyDescription={
          query.data?.length
            ? "Change or clear the filters to see more results."
            : "Add a file to make it available to agents."
        }
        emptyAction={
          query.data?.length && table.hasActiveFilters ? (
            <Button
              data-testid="admin-download-clear-filters"
              size="small"
              variant="outlined"
              onClick={table.clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: "Filter downloads",
          testId: "downloads-filters",
          hasActiveFilters: table.hasActiveFilters,
          onClear: table.clearFilters,
          children: (
            <>
              <TextField
                data-testid="admin-download-search"
                id={searchId}
                label="Search"
                type="search"
                size="small"
                autoComplete="off"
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
        {table.pagedRows.map((row) => (
          <TableRow
            key={row.id}
            hover
            selected={row.id === selectedId}
            onClick={(event) => {
              if (!(event.target instanceof Element && event.target.closest("button"))) {
                setSelectedId(row.id);
              }
            }}
            sx={{ cursor: "pointer" }}
          >
            <TableCell component="th" scope="row">
              {row.title}
            </TableCell>
            <TableCell>{row.category}</TableCell>
            <TableCell>{row.service ?? "All agents"}</TableCell>
            <TableCell>
              <StatusBadge
                status={row.active ? "success" : "neutral"}
                label={statusLabel(row.active ? "active" : "inactive")}
              />
            </TableCell>
            <TableCell align="right">{row.sortOrder}</TableCell>
            <TableCell>
              <CopyableId value={row.id} label="download ID" />
            </TableCell>
            <TableCell>
              <Stack direction="row" gap={0.5} sx={{ whiteSpace: "nowrap" }}>
                <Button
                  data-testid="admin-download-row-edit"
                  size="small"
                  aria-label={`Edit ${row.title}`}
                  onClick={() => setEditor({ item: row })}
                >
                  Edit
                </Button>
                <Button
                  data-testid="admin-download-row-delete"
                  size="small"
                  color="error"
                  aria-label={`Delete ${row.title}`}
                  onClick={() => setDeleting(row)}
                >
                  Delete
                </Button>
              </Stack>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>

      <DetailDrawer
        open={Boolean(selectedItem)}
        onClose={() => setSelectedId(undefined)}
        title={selectedItem?.title ?? "Downloads"}
        subtitle={selectedItem?.category}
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
                data-testid="admin-download-detail-edit"
                variant="outlined"
                onClick={() => setEditor({ item: selectedItem })}
              >
                Edit
              </Button>
              <Button
                data-testid="admin-download-detail-delete"
                variant="outlined"
                color="error"
                onClick={() => setDeleting(selectedItem)}
              >
                Delete
              </Button>
            </Stack>
          )
        }
      >
        {selectedItem && (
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
              { label: "Category", value: selectedItem.category },
              { label: "Service", value: selectedItem.service ?? "All agents" },
              { label: "Sort order", value: selectedItem.sortOrder },
              { label: "Description", value: selectedItem.description || "—" },
            ]}
          />
        )}
      </DetailDrawer>
      {editor && (
        <EditDownload item={editor.item} close={() => setEditor(undefined)} saved={saved} />
      )}
      {deleting && (
        <ActionDialog
          title="Delete download"
          label="Delete"
          close={() => setDeleting(undefined)}
          submit={async () => {
            await remove({ id: deleting.id }).unwrap();
            saved();
          }}
        >
          {() => <Typography>Delete “{deleting.title}” and its file?</Typography>}
        </ActionDialog>
      )}
    </Stack>
  );
}
