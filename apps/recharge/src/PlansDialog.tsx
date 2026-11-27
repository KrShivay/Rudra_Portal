import { useState } from "react";
import { Dialog, DialogTitle, DialogContent, DialogActions, Tab, Tabs } from "@mui/material";
import { useListRechargePlansQuery, type ListRechargePlansApiResponse } from "@rd/api-client";
import { Button, EmptyState, Paper, SearchSelect, Stack, Typography } from "@rd/ui";
import { amountLabel } from "./recharge";

export type Plan = ListRechargePlansApiResponse["items"][number];
const categoryNames: Record<string, string> = {
  unlimited: "Unlimited",
  data: "Data",
  talktime: "Talktime",
  topup: "Top-up",
};
const categoryLabel = (value: string) => categoryNames[value] ?? value.replaceAll("_", " ");

export function PlansDialog({
  operatorCode,
  circleCode,
  onSelect,
  onClose,
}: {
  operatorCode: string;
  circleCode: string;
  onSelect: (plan: Plan) => void;
  onClose: () => void;
}) {
  const [category, setCategory] = useState("");
  const plans = useListRechargePlansQuery({ operatorCode, circleCode });
  const items = plans.currentData?.items ?? [];
  const categories = [...new Set(items.map((plan) => plan.category))];
  const active = categories.includes(category) ? category : "";
  const visible = items.filter((plan) => !active || plan.category === active);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="recharge-plans-title">
      <DialogTitle id="recharge-plans-title">Browse prepaid plans</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <SearchSelect
            label="Search plans"
            value={null}
            onChange={(plan) => {
              if (plan) onSelect(plan);
            }}
            options={visible}
            getOptionLabel={(plan) => amountLabel(plan.amount)}
            getOptionKey={(plan) => plan.id}
            getOptionSearchText={(plan) =>
              `${amountLabel(plan.amount)} ${plan.amount / 100} ${plan.description} ${plan.validity} ${categoryLabel(plan.category)}`
            }
            renderOption={(plan) => ({
              primary: amountLabel(plan.amount),
              secondary: `${plan.validity} · ${plan.description}`,
            })}
            loading={plans.isLoading}
            noOptionsText="No matching plans"
            disablePortal
          />
          {items.length > 0 && (
            <Tabs
              aria-label="Plan categories"
              value={active}
              onChange={(_, value: string) => setCategory(value)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
            >
              <Tab label="All" value="" />
              {categories.map((value) => (
                <Tab key={value} label={categoryLabel(value)} value={value} />
              ))}
            </Tabs>
          )}
          {plans.isError && !plans.currentData ? (
            <Stack alignItems="center">
              <EmptyState title="Plans unavailable">
                You can enter an amount on the recharge form.
              </EmptyState>
              <Button variant="outlined" onClick={() => void plans.refetch()}>
                Retry
              </Button>
            </Stack>
          ) : plans.isLoading ? (
            <Typography role="status">Loading plans…</Typography>
          ) : visible.length === 0 ? (
            <EmptyState title="No matching plans">
              You can enter an amount on the recharge form.
            </EmptyState>
          ) : (
            visible.map((plan) => (
              <Paper key={plan.id} variant="outlined" sx={{ p: 2 }}>
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1}
                  alignItems={{ sm: "center" }}
                >
                  <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={600}>{amountLabel(plan.amount)}</Typography>
                    <Typography variant="body2">{plan.description}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {plan.validity}
                    </Typography>
                  </Stack>
                  <Button
                    variant="outlined"
                    onClick={() => onSelect(plan)}
                    aria-label={`Select ${amountLabel(plan.amount)} plan`}
                  >
                    Select
                  </Button>
                </Stack>
              </Paper>
            ))
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
