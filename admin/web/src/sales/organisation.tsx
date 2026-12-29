import { useEffect, useState, type DragEvent } from "react";
import { Box, Button, Panel, Stack, Typography } from "@rd/ui";
import type { GetHierarchyTreeApiResponse } from "../api/generated-api";
import { QueryError } from "../forms";
import { salesApi } from "./api";
import { EmployeePicker, useSalesMessages, type PickedEmployee } from "./common";
import { MoveDialog } from "./employee-dialogs";
import { TailMappings } from "./tail-mappings";

type Node = GetHierarchyTreeApiResponse["items"][number];

type Tree = {
  canMove: boolean;
  open: ReadonlySet<string>;
  toggle: (id: string) => void;
  chosen?: string;
  choose: (employee: PickedEmployee) => void;
  picked?: PickedEmployee;
  pick: (employee: PickedEmployee | undefined) => void;
  move: (id: string, target?: PickedEmployee) => void;
};

export function Organisation({
  canManage,
  canFind,
  canMove,
}: {
  canManage: boolean;
  canFind: boolean;
  canMove: boolean;
}) {
  const m = useSalesMessages();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<PickedEmployee>();
  const [searched, setSearched] = useState<PickedEmployee | null>(null);
  const [picked, setPicked] = useState<PickedEmployee>();
  const [moving, setMoving] = useState<{ id: string; target?: PickedEmployee }>();
  const path = salesApi.useGetHierarchyPathQuery(
    { employeeId: searched?.id ?? "" },
    { skip: !searched, refetchOnMountOrArgChange: true },
  );
  const steps = searched ? path.currentData?.items : undefined;

  // Open the tree down to the searched employee.
  useEffect(() => {
    if (steps) setOpen((now) => new Set([...now, ...steps.slice(0, -1).map((step) => step.id)]));
  }, [steps]);

  const tree: Tree = {
    canMove: canMove && canFind,
    open,
    toggle: (id) =>
      setOpen((now) => {
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    chosen: chosen?.id,
    choose: setChosen,
    picked,
    pick: setPicked,
    move: (id, target) => {
      setPicked(undefined);
      setMoving({ id, target });
    },
  };

  return (
    <>
      <Panel title={m.organisation} description={tree.canMove ? m.organisationHint : undefined}>
        <Stack
          spacing={2}
          data-testid="admin-organisation"
          onKeyDown={(event) => event.key === "Escape" && setPicked(undefined)}
        >
          {canFind ? (
            <Box sx={{ maxWidth: 420 }}>
              <EmployeePicker
                testId="admin-tree-search"
                label={m.findEmployee}
                value={searched}
                onChange={(employee) => {
                  setSearched(employee);
                  if (employee) setChosen(employee);
                }}
              />
            </Box>
          ) : (
            <Typography color="text.secondary" data-testid="admin-tree-search-unavailable">
              {m.findUnavailable}
            </Typography>
          )}
          {searched && path.isError && (
            <QueryError error={path.error} retry={path.refetch} testId="admin-tree-path-error" />
          )}
          {steps && (
            <Stack
              component="nav"
              aria-label={m.pathToTop}
              data-testid="admin-tree-path"
              direction="row"
              flexWrap="wrap"
              alignItems="center"
              gap={0.5}
            >
              <Typography variant="body2" color="text.secondary">
                {m.pathToTop}:
              </Typography>
              {steps.map((step, index) => (
                <Stack key={step.id} direction="row" alignItems="center" gap={0.5}>
                  {index > 0 && <span aria-hidden>›</span>}
                  <Button
                    size="small"
                    testId={`admin-tree-path-${step.id}`}
                    onClick={() => setChosen(step)}
                  >
                    {step.fullName} ({step.levelLabel})
                  </Button>
                </Stack>
              ))}
            </Stack>
          )}
          <Typography
            role="status"
            data-testid="admin-tree-picked"
            sx={picked ? undefined : { position: "absolute", width: "1px", height: "1px", m: 0 }}
          >
            {picked ? m.pickedUp(picked.fullName) : ""}
          </Typography>
          <Box sx={{ overflowX: "auto" }}>
            <Branch tree={tree} />
          </Box>
        </Stack>
      </Panel>
      <TailMappings employee={chosen} canManage={canManage} canFind={canFind} />
      {moving && <MoveDialog {...moving} canReadHierarchy close={() => setMoving(undefined)} />}
    </>
  );
}

/** One level of the tree; its children are only loaded when it is opened. */
function Branch({ parentId, tree }: { parentId?: string; tree: Tree }) {
  const m = useSalesMessages();
  const nodes = salesApi.useGetHierarchyTreeQuery(
    { parentId },
    { refetchOnMountOrArgChange: true },
  );
  const suffix = parentId ? `-${parentId}` : "";
  if (nodes.isError)
    return (
      <QueryError error={nodes.error} retry={nodes.refetch} testId={`admin-tree-error${suffix}`} />
    );
  if (!nodes.currentData)
    return (
      <Typography role="status" data-testid={`admin-tree-loading${suffix}`}>
        {m.loading}
      </Typography>
    );
  if (!parentId && nodes.currentData.items.length === 0)
    return <Typography data-testid="admin-tree-empty">{m.noTree}</Typography>;
  return (
    <Stack component="ul" spacing={1} sx={{ listStyle: "none", m: 0, pl: parentId ? 3 : 0 }}>
      {nodes.currentData.items.map((node) => (
        <TreeNode key={node.id} node={node} tree={tree} />
      ))}
    </Stack>
  );
}

function TreeNode({ node, tree }: { node: Node; tree: Tree }) {
  const m = useSalesMessages();
  const expanded = tree.open.has(node.id);
  const self = tree.picked?.id === node.id;
  const name = node.fullName;
  return (
    <Box component="li">
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        gap={1}
        data-testid={`admin-tree-node-${node.id}`}
        draggable={tree.canMove}
        onDragStart={(event: DragEvent) => {
          event.dataTransfer?.setData("text/plain", node.id);
          tree.pick(node);
        }}
        onDragOver={(event: DragEvent) => tree.picked && !self && event.preventDefault()}
        onDrop={(event: DragEvent) => {
          event.preventDefault();
          if (tree.picked && !self) tree.move(tree.picked.id, node);
        }}
        onDragEnd={() => tree.pick(undefined)}
        sx={{
          cursor: tree.canMove ? "grab" : undefined,
          border: "1px solid var(--rd-fx-border)",
          borderColor: tree.chosen === node.id ? "var(--rd-fx-primary)" : undefined,
          borderRadius: "var(--rd-fx-radius-control)",
          px: 1,
          py: 0.5,
          minWidth: 260,
        }}
      >
        {node.directReportCount > 0 ? (
          <Button
            size="small"
            testId={`admin-tree-toggle-${node.id}`}
            aria-expanded={expanded}
            aria-label={expanded ? m.collapse(name) : m.expand(name)}
            onClick={() => tree.toggle(node.id)}
            sx={{ minWidth: 32 }}
          >
            {expanded ? "−" : "+"}
          </Button>
        ) : (
          <Box sx={{ width: 32 }} />
        )}
        <Box sx={{ flex: "1 1 200px", minWidth: 0, overflowWrap: "anywhere" }}>
          <Button
            size="small"
            testId={`admin-tree-choose-${node.id}`}
            aria-pressed={tree.chosen === node.id}
            onClick={() => tree.choose(node)}
          >
            {name}
          </Button>
          <Typography variant="caption" color="text.secondary" component="div">
            {node.employeeCode} · {node.levelLabel} · {m.direct(node.directReportCount)} ·{" "}
            {m.total(node.totalSubtreeCount)}
          </Typography>
        </Box>
        {tree.canMove && (
          <>
            {tree.picked && !self ? (
              <Button
                size="small"
                variant="contained"
                testId={`admin-tree-drop-${node.id}`}
                aria-label={m.moveUnderName(tree.picked.fullName, name)}
                onClick={() => tree.move(tree.picked!.id, node)}
              >
                {m.moveUnder}
              </Button>
            ) : (
              <Button
                size="small"
                testId={`admin-tree-pick-${node.id}`}
                aria-label={`${self ? m.cancelPickUp : m.pickUp}: ${name}`}
                aria-pressed={self}
                onClick={() => tree.pick(self ? undefined : node)}
              >
                {self ? m.cancelPickUp : m.pickUp}
              </Button>
            )}
            <Button
              size="small"
              variant="outlined"
              testId={`admin-tree-move-${node.id}`}
              aria-label={`${m.move}: ${name}`}
              onClick={() => tree.move(node.id)}
            >
              {m.move}
            </Button>
          </>
        )}
      </Stack>
      {expanded && node.directReportCount > 0 && (
        <Box sx={{ mt: 1 }}>
          <Branch parentId={node.id} tree={tree} />
        </Box>
      )}
    </Box>
  );
}
