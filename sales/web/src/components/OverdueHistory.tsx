import { useCallback, useState } from "react";
import { Card, Stack, Typography } from "@mui/material";
import { formatInr } from "@rd/ui";
import type { Client } from "../api";
import type { SalesOverdueHistoryApiResponse as History } from "../api/generated-api";
import type { Messages } from "../messages";
import { formatIstDate, formatIstDateTime } from "../time";
import { Photo } from "./Photo";
import { CursorList } from "./CursorList";
import { EmptyState } from "./States";

type Props = { client: Client; m: Messages; id: string };
type Interaction = History["items"][number];
const interactionId = (item: Interaction) => item.id;

export function OverdueHistory({ client, id, m }: Props) {
  const [figures, setFigures] = useState<History["figureHistory"]>();
  const load = useCallback(
    async (cursor?: string) => {
      const page = await client.overdueHistory(id, cursor);
      // Every cursor page includes the complete upload history.
      if (!cursor) setFigures(page.figureHistory);
      return page;
    },
    [client, id],
  );
  const t = m.overdue;
  return (
    <Stack spacing={2} data-testid="sales-overdue-history">
      <Typography component="h2" variant="h2">
        {t.history}
      </Typography>
      <CursorList
        prefix="sales-overdue-history"
        load={load}
        rowId={interactionId}
        empty={t.noHistory}
        m={m}
      >
        {(items) => (
          <Stack spacing={1.5} data-testid="sales-overdue-interactions">
            {items.map((item) => (
              <InteractionRow key={item.id} item={item} client={client} m={m} />
            ))}
          </Stack>
        )}
      </CursorList>
      {figures && (
        <Stack spacing={1.5} data-testid="sales-overdue-figures">
          <Typography component="h2" variant="h2">
            {t.figures}
          </Typography>
          {!figures.length && (
            <EmptyState testId="sales-overdue-figures-empty" text={t.noFigures} />
          )}
          {figures.map((f, i) => (
            <Card key={i} sx={{ p: 2 }} data-testid={`sales-overdue-figure-${i}`}>
              <Typography>
                {t.asOf}: {formatIstDate(f.asOfDate)} · {f.listed ? t.listed : t.removed}
              </Typography>
              <Typography>
                {t.amount}: {formatInr(f.overdueAmountPaise / 100)} · {t.dpd}: {f.dpd}
              </Typography>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

function InteractionRow({
  item: v,
  m,
  client,
}: {
  item: Interaction;
  m: Messages;
  client: Client;
}) {
  const t = m.overdue;
  return (
    <Card
      component="article"
      aria-labelledby={`sales-overdue-title-${v.id}`}
      data-testid={`sales-overdue-interaction-${v.id}`}
      sx={{ p: 2 }}
    >
      <Stack spacing={1}>
        <Typography component="h3" variant="h3" id={`sales-overdue-title-${v.id}`}>
          {t[v.interactionType]} · {v.outcomeLabel} · {formatIstDateTime(v.createdAt)}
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
            {t.next}: {formatIstDateTime(v.nextVisitAt)}
          </Typography>
        )}
        {v.paymentMade && v.paymentAmountPaise !== null && (
          <Typography>
            {t.paid}{" "}
            {(v.paymentAmountPaise / 100).toLocaleString("en-IN", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </Typography>
        )}
        {v.paymentMade === false && v.nonPaymentReasonLabel && (
          <Typography>
            {t.reason}: {v.nonPaymentReasonLabel}
          </Typography>
        )}
        {v.shopAddress && (
          <Typography>
            {m.lead.address}: {v.shopAddress}
          </Typography>
        )}
        {v.pincode && (
          <Typography>
            {m.lead.pincode}: {v.pincode}
          </Typography>
        )}
        {v.alternateMobile && (
          <Typography>
            {m.lead.alternateMobile}: {v.alternateMobile}
          </Typography>
        )}
        {v.interactionType === "visit" && (
          <Typography>
            {v.distanceM === null
              ? m.joiners.unknownDistance
              : `${Math.round(v.distanceM)} ${m.joiners.distance}`}
          </Typography>
        )}
        {v.hasPaymentProof && (
          <Photo
            id={v.id}
            load={client.overdueProof}
            m={m}
            testId={`sales-overdue-proof-${v.id}`}
            alt={t.proof}
            showLabel={t.showProof}
            onDemand
          />
        )}
        {v.hasShopPhoto && (
          <Photo
            id={v.id}
            load={client.overdueShop}
            m={m}
            testId={`sales-overdue-shop-${v.id}`}
            alt={m.lead.photoHeading}
            showLabel={t.showShop}
            onDemand
          />
        )}
      </Stack>
    </Card>
  );
}
