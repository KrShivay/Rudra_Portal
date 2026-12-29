import { useCallback } from "react";
import { Card, Link, Stack, Typography } from "@mui/material";
import type { Client } from "../api";
import type { SalesVisitsListApiArg, SalesVisitsListApiResponse } from "../api/generated-api";
import type { Messages } from "../messages";
import { formatIstDateTime } from "../time";
import { CursorList } from "./CursorList";
import { Photo } from "./Photo";

type Visit = SalesVisitsListApiResponse["items"][number];
const visitId = (visit: Visit) => visit.id;

export function VisitHistory({
  client,
  m,
  subjectType,
  subjectId,
}: SalesVisitsListApiArg & { client: Client; m: Messages }) {
  const load = useCallback(
    (cursor?: string) => client.visitsList({ subjectId, subjectType, cursor }),
    [client, subjectId, subjectType],
  );
  return (
    <Stack
      component="section"
      aria-labelledby="sales-visits-heading"
      spacing={1.5}
      data-testid="sales-visits"
      sx={{ overflowWrap: "anywhere" }}
    >
      <Typography component="h2" variant="h2" id="sales-visits-heading">
        {m.joiners.visits}
      </Typography>
      <CursorList
        key={subjectType + subjectId}
        m={m}
        prefix="sales-visits"
        load={load}
        rowId={visitId}
        empty={m.joiners.noVisits}
      >
        {(items) => (
          <Stack spacing={1.5} data-testid="sales-visits-list">
            {items.map((v) => (
              <Card
                component="article"
                aria-labelledby={`sales-visit-title-${v.id}`}
                key={v.id}
                data-testid={`sales-visit-row-${v.id}`}
                sx={{ p: 2 }}
              >
                <Stack spacing={1}>
                  <Typography component="h3" variant="h3" id={`sales-visit-title-${v.id}`}>
                    {v.outcomeLabel} · {formatIstDateTime(v.createdAt)}
                  </Typography>
                  <Typography>
                    {m.joiners.employee}: {v.employeeName} ({v.employeeCode})
                  </Typography>
                  {v.remarks && (
                    <Typography>
                      {m.lead.remarks}: {v.remarks}
                    </Typography>
                  )}
                  {v.nextVisitAt && (
                    <Typography>
                      {m.leads.nextVisit}: {formatIstDateTime(v.nextVisitAt)}
                    </Typography>
                  )}
                  <Typography>
                    {v.distanceM === null
                      ? m.joiners.unknownDistance
                      : `${Math.round(v.distanceM)} ${m.joiners.distance}`}
                  </Typography>
                  <Link
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.latitude},${v.longitude}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`sales-visit-map-${v.id}`}
                    sx={{
                      minHeight: 44,
                      display: "inline-flex",
                      alignItems: "center",
                      alignSelf: "start",
                    }}
                  >
                    {m.openInMaps}
                  </Link>
                  <Photo
                    id={v.id}
                    load={client.visitPhoto}
                    alt={m.joiners.visitPhoto}
                    testId={`sales-visit-photo-${v.id}`}
                    m={m}
                    onDemand
                  />
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </CursorList>
    </Stack>
  );
}
