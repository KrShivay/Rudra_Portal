import { useState } from "react";
import { DialogTitle, DialogContent, DialogActions, Tab, Tabs } from "@mui/material";
import {
  useListOttPlansQuery,
  useListRechargePlansQuery,
  type ListRechargePlansApiResponse,
} from "@rd/api-client";
import { Button, Dialog, EmptyState, Paper, SearchSelect, Stack, Typography } from "@rd/ui";
import { amountLabel } from "./recharge";

export type Plan = ListRechargePlansApiResponse["items"][number];
const categoryNames: Record<string, string> = {
  unlimited: "Unlimited",
  data: "Data",
  talktime: "Talktime",
  topup: "Top-up",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annual: "Annual",
  sports: "Sports",
};
const categoryLabel = (value: string) => categoryNames[value] ?? value.replaceAll("_", " ");
const planSearchText = (plan: Plan) =>
  `${amountLabel(plan.amount)} ${plan.amount / 100} ${plan.description} ${plan.validity} ${categoryLabel(plan.category)}`;

export function PlansDialog({
  kind = "prepaid",
  operatorCode,
  circleCode = "",
  onSelect,
  onClose,
}: {
  kind?: "prepaid" | "ott";
  operatorCode: string;
  circleCode?: string;
  onSelect: (plan: Plan) => void;
  onClose: () => void;
}) {
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const prepaidPlans = useListRechargePlansQuery(
    { operatorCode, circleCode },
    { skip: kind === "ott" },
  );
  const ottPlans = useListOttPlansQuery({ operatorCode }, { skip: kind !== "ott" });
  const plans = kind === "ott" ? ottPlans : prepaidPlans;
  const items = plans.currentData?.items ?? [];
  const categories = [...new Set(items.map((plan) => plan.category))];
  const active = categories.includes(category) ? category : "";
  const term = query.trim().toLowerCase();
  const visible = items.filter(
    (plan) =>
      (!active || plan.category === active) &&
      (!term || planSearchText(plan).toLowerCase().includes(term)),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="recharge-plans-title"
      testId="recharge-plans-dialog"
    >
      <DialogTitle id="recharge-plans-title">
        {kind === "ott" ? "Browse OTT plans" : "Browse prepaid plans"}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <SearchSelect
            testId="recharge-plans-search"
            label="Search plans"
            value={null}
            onChange={(plan) => {
              if (plan) onSelect(plan);
            }}
            options={visible}
            getOptionLabel={(plan) => amountLabel(plan.amount)}
            getOptionKey={(plan) => plan.id}
            getOptionSearchText={planSearchText}
            onInputChange={setQuery}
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
              data-testid="recharge-plans-categories"
              aria-label="Plan categories"
              value={active}
              onChange={(_, value: string) => setCategory(value)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
            >
              <Tab label="All" value="" data-testid="recharge-plans-category-all" />
              {categories.map((value) => (
                <Tab
                  key={value}
                  label={categoryLabel(value)}
                  value={value}
                  data-testid={`recharge-plans-category-${value}`}
                />
              ))}
            </Tabs>
          )}
          {plans.isError && !plans.currentData ? (
            <EmptyState
              testId="recharge-plans-error"
              title="Plans unavailable"
              description="Try another operator or refresh."
              action={
                <Button
                  variant="outlined"
                  onClick={() => void plans.refetch()}
                  testId="recharge-plans-retry-button"
                >
                  Retry
                </Button>
              }
            />
          ) : plans.isLoading ? (
            <Typography role="status" data-testid="recharge-plans-loading">
              Loading plans…
            </Typography>
          ) : visible.length === 0 ? (
            <EmptyState
              testId="recharge-plans-empty"
              title="No matching plans"
              description="Try clearing the search or choosing another plan category."
              actionLabel={query || active ? "Clear search" : undefined}
              onAction={
                query || active
                  ? () => {
                      setQuery("");
                      setCategory("");
                    }
                  : undefined
              }
            />
          ) : (
            visible.map((plan) => (
              <Paper
                key={plan.id}
                variant="outlined"
                sx={{ p: 2 }}
                data-testid={`recharge-plan-row-${plan.id}`}
              >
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
                    testId={`recharge-plan-select-${plan.id}`}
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
        <Button onClick={onClose} testId="recharge-plans-close-button">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
