import { useState } from "react";
import { MenuItem, TextField } from "@mui/material";
import { Box, Button, Panel, Stack, Typography } from "@rd/ui";
import type { ListHierarchyTailMappingsApiResponse } from "../api/generated-api";
import { QueryError } from "../forms";
import { salesApi } from "./api";
import {
  EmployeePicker,
  missing,
  reasonError,
  ReasonInput,
  SalesDialog,
  useSalesMessages,
  type PickedEmployee,
} from "./common";

type Mapping = ListHierarchyTailMappingsApiResponse["asViewer"][number];

export function TailMappings({
  employee,
  canManage,
  canFind,
}: {
  employee?: PickedEmployee;
  canManage: boolean;
  canFind: boolean;
}) {
  const m = useSalesMessages();
  const mappings = salesApi.useListHierarchyTailMappingsQuery(
    { employeeId: employee?.id ?? "" },
    { skip: !employee, refetchOnMountOrArgChange: true },
  );
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Mapping>();
  const data = mappings.currentData;

  const list = (title: string, items: Mapping[], testId: string) => (
    <Box data-testid={testId}>
      <Typography component="h3" fontWeight={600}>
        {title}
      </Typography>
      {items.length === 0 && (
        <Typography color="text.secondary" data-testid={`${testId}-empty`}>
          {m.noTail}
        </Typography>
      )}
      {items.map((item) => (
        <Stack
          key={item.id}
          direction="row"
          flexWrap="wrap"
          alignItems="center"
          gap={1}
          data-testid={`admin-tail-row-${item.id}`}
        >
          <Typography>
            {item.peerCode} · {item.peerName}
          </Typography>
          {canManage && (
            <Button
              size="small"
              color="error"
              testId={`admin-tail-remove-${item.id}`}
              aria-label={`${m.removeTail}: ${item.peerName}`}
              onClick={() => setRemoving(item)}
            >
              {m.removeTail}
            </Button>
          )}
        </Stack>
      ))}
    </Box>
  );

  return (
    <Panel title={m.tailMappings} testId="admin-tail">
      {!employee ? (
        <Typography color="text.secondary" data-testid="admin-tail-none">
          {m.chooseEmployee}
        </Typography>
      ) : mappings.isError ? (
        <QueryError error={mappings.error} retry={mappings.refetch} testId="admin-tail-error" />
      ) : !data ? (
        <Typography role="status" data-testid="admin-tail-loading">
          {m.loading}
        </Typography>
      ) : (
        <Stack spacing={2} alignItems="flex-start">
          <Typography data-testid="admin-tail-employee">
            {employee.employeeCode} · {employee.fullName}
          </Typography>
          {list(m.viewerList, data.asViewer, "admin-tail-viewer")}
          {list(m.targetList, data.asTarget, "admin-tail-target")}
          {canManage && canFind && (
            <Button variant="contained" testId="admin-tail-add" onClick={() => setAdding(true)}>
              {m.addTail}
            </Button>
          )}
        </Stack>
      )}
      {adding && employee && <AddDialog employee={employee} close={() => setAdding(false)} />}
      {removing && <RemoveDialog mapping={removing} close={() => setRemoving(undefined)} />}
    </Panel>
  );
}

function AddDialog({ employee, close }: { employee: PickedEmployee; close: () => void }) {
  const m = useSalesMessages();
  const [direction, setDirection] = useState<"viewer" | "target">("viewer");
  const [other, setOther] = useState<PickedEmployee | null>(null);
  const [reason, setReason] = useState("");
  const [add] = salesApi.useAddHierarchyTailMappingMutation();
  const viewer = direction === "viewer";
  return (
    <SalesDialog
      testId="admin-tail-dialog"
      title={`${m.addTail}: ${employee.fullName}`}
      shown={["targetEmployeeId", "viewerEmployeeId", "reason"]}
      close={close}
      check={() => ({
        ...missing({ [viewer ? "targetEmployeeId" : "viewerEmployeeId"]: other?.id }, [
          viewer ? "targetEmployeeId" : "viewerEmployeeId",
        ]),
        ...reasonError(reason),
      })}
      save={() =>
        add({
          body: {
            viewerEmployeeId: viewer ? employee.id : other!.id,
            targetEmployeeId: viewer ? other!.id : employee.id,
            reason: reason.trim(),
          },
        }).unwrap()
      }
    >
      {(field) => {
        // The server names the side that is wrong; both sides are shown on the one picker.
        const side = field("targetEmployeeId").error
          ? field("targetEmployeeId")
          : field("viewerEmployeeId");
        return (
          <>
            <TextField
              select
              name="direction"
              label={m.direction}
              value={direction}
              onChange={(event) => setDirection(event.target.value as typeof direction)}
              data-testid="admin-tail-direction-field"
              SelectProps={{
                SelectDisplayProps: { "data-testid": "admin-tail-direction" } as object,
              }}
            >
              <MenuItem value="viewer" data-testid="admin-tail-direction-viewer">
                {m.directionViewer(employee.fullName)}
              </MenuItem>
              <MenuItem value="target" data-testid="admin-tail-direction-target">
                {m.directionTarget(employee.fullName)}
              </MenuItem>
            </TextField>
            <EmployeePicker
              testId="admin-tail-other"
              label={m.otherEmployee}
              value={other}
              exclude={employee.id}
              field={side}
              onChange={setOther}
            />
            <ReasonInput
              testId="admin-tail-reason"
              field={field}
              value={reason}
              onChange={setReason}
            />
          </>
        );
      }}
    </SalesDialog>
  );
}

function RemoveDialog({ mapping, close }: { mapping: Mapping; close: () => void }) {
  const m = useSalesMessages();
  const [reason, setReason] = useState("");
  const [remove] = salesApi.useRemoveHierarchyTailMappingMutation();
  return (
    <SalesDialog
      testId="admin-tail-remove-dialog"
      title={m.removeTail}
      label={m.removeTail}
      destructive
      shown={["reason"]}
      close={close}
      check={() => reasonError(reason)}
      save={() => remove({ id: mapping.id, body: { reason: reason.trim() } }).unwrap()}
    >
      {(field) => (
        <>
          <Typography>{m.removeTailBody(mapping.peerName)}</Typography>
          <ReasonInput
            testId="admin-tail-remove-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}
