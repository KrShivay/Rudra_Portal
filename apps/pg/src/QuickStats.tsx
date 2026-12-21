import { useState } from "react";
import { useGetPgStatsQuery } from "@rd/api-client";
import { Button, Panel, Stack, Typography } from "@rd/ui";
import { PgLoad, usePgMessages } from "./PgForm";
import { PgTable } from "./PgTable";
import { money } from "./pg";

export function QuickStats() {
  const msg = usePgMessages();
  const [period, setPeriod] = useState<"daily" | "monthly">("daily");
  const query = useGetPgStatsQuery({ period }, { refetchOnMountOrArgChange: true });
  return (
    <Panel testId="pg-stats" title={msg.stats}>
      <Stack spacing={2}>
        <Stack direction="row" gap={1}>
          {(["daily", "monthly"] as const).map((value) => (
            <Button
              testId={`pg-stats-period-${value}`}
              key={value}
              variant={value === period ? "contained" : "outlined"}
              aria-pressed={value === period}
              onClick={() => setPeriod(value)}
            >
              {msg[value]}
            </Button>
          ))}
        </Stack>
        {query.isError ? (
          <PgLoad retry={() => void query.refetch()} />
        ) : !query.currentData ? (
          <PgLoad />
        ) : (
          <>
            <Typography>
              {query.currentData.from} – {query.currentData.to}
            </Typography>
            <PgTable
              testId="pg-stats-table"
              label={msg.stats}
              rows={[
                [msg.category, msg.count, msg.amount, msg.fee, msg.net],
                ...query.currentData.totals.map(
                  ({ category, count, amount, fee, settlementAmount }) => [
                    msg.categories[category] ?? category,
                    String(count),
                    money(amount),
                    money(fee),
                    money(settlementAmount),
                  ],
                ),
              ]}
            />
          </>
        )}
      </Stack>
    </Panel>
  );
}
