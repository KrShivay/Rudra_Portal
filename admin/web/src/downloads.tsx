import { useState } from "react";
import { Checkbox, FormControlLabel, TableCell, TableRow, TextField } from "@mui/material";
import { Button, PageHeader, Stack, StatusBadge, Typography } from "@rd/ui";
import {
  useDeleteV1DownloadsByIdMutation,
  useGetV1DownloadsQuery,
  usePatchV1DownloadsByIdMutation,
  usePostV1DownloadsMutation,
  type GetV1DownloadsApiResponse,
  type PostV1DownloadsApiArg,
} from "./api/generated-api";
import { activeFilters, CopyableId, LocalAdminTable } from "./AdminTable";
import { ActionDialog, field } from "./forms";

type Item = GetV1DownloadsApiResponse[number];
type FileInput = PostV1DownloadsApiArg["body"]["file"];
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
  const [create] = usePostV1DownloadsMutation();
  const [update] = usePatchV1DownloadsByIdMutation();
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
    } else {
      if (!file) throw invalidFile();
      await create({ body: { ...body, file } }).unwrap();
    }
    saved();
  }

  return (
    <ActionDialog title={item ? "Edit download" : "Add download"} submit={submit} close={close}>
      {(invalid) => (
        <>
          <TextField
            label="Title"
            name="title"
            required
            defaultValue={item?.title}
            inputProps={{ maxLength: 120 }}
            error={invalid.includes("title")}
          />
          <TextField
            label="Category"
            name="category"
            required
            defaultValue={item?.category}
            inputProps={{ maxLength: 60 }}
            error={invalid.includes("category")}
          />
          <TextField
            label="Service entitlement"
            name="service"
            defaultValue={item?.service ?? ""}
            inputProps={{ maxLength: 80 }}
            error={invalid.includes("service")}
            helperText="Enter an entitlement code such as recharge or aeps. Leave blank for all agents."
          />
          <TextField
            label="Description"
            name="description"
            multiline
            minRows={2}
            defaultValue={item?.description}
            inputProps={{ maxLength: 500 }}
            error={invalid.includes("description")}
          />
          <TextField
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
            label="Sort order"
            name="sortOrder"
            type="number"
            required
            defaultValue={item?.sortOrder ?? ""}
            inputProps={{ step: 1, min: -2147483648, max: 2147483647 }}
            error={invalid.includes("sortOrder")}
          />
          <FormControlLabel
            control={<Checkbox name="active" defaultChecked={item?.active ?? false} />}
            label="Active"
          />
        </>
      )}
    </ActionDialog>
  );
}

export function Downloads() {
  const query = useGetV1DownloadsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [remove] = useDeleteV1DownloadsByIdMutation();
  const [editor, setEditor] = useState<{ item?: Item }>();
  const [deleting, setDeleting] = useState<Item>();

  function saved() {
    setEditor(undefined);
    setDeleting(undefined);
    void query.refetch();
  }

  return (
    <Stack spacing={2}>
      <PageHeader
        title="Downloads"
        actions={
          <Button variant="contained" onClick={() => setEditor({})}>
            Add download
          </Button>
        }
      />
      <LocalAdminTable
        title="Downloads"
        columns={[
          "Title",
          "Category",
          "Service",
          "Status",
          { label: "Sort order", numeric: true },
          "ID",
          "Actions",
        ]}
        query={query}
        loading={query.isLoading}
        rows={query.data}
        empty="No downloads yet."
        statuses={activeFilters}
        getStatus={(row) => (row.active ? "active" : "inactive")}
        getSearchText={(row) => [row.title, row.category, row.service, row.description].join(" ")}
        renderRow={(row) => (
          <TableRow key={row.id} hover>
            <TableCell component="th" scope="row">
              {row.title}
            </TableCell>
            <TableCell>{row.category}</TableCell>
            <TableCell>{row.service ?? "All agents"}</TableCell>
            <TableCell>
              <StatusBadge
                status={row.active ? "success" : "neutral"}
                label={row.active ? "Active" : "Inactive"}
              />
            </TableCell>
            <TableCell align="right">{row.sortOrder}</TableCell>
            <TableCell>
              <CopyableId value={row.id} label="download ID" />
            </TableCell>
            <TableCell>
              <Stack direction="row">
                <Button aria-label={`Edit ${row.title}`} onClick={() => setEditor({ item: row })}>
                  Edit
                </Button>
                <Button aria-label={`Delete ${row.title}`} onClick={() => setDeleting(row)}>
                  Delete
                </Button>
              </Stack>
            </TableCell>
          </TableRow>
        )}
      />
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
