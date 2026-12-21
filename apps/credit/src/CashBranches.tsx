import { useState } from "react";
import { DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { api } from "@rd/api-client";
import { Box, Button, Dialog, EmptyState, Skeleton, Stack, Typography } from "@rd/ui";
import type { DepositBank } from "./DepositBanksPage";

const firstPage = { search: "", offset: 0 };

export function CashBranches({ bank, close }: { bank: DepositBank; close: () => void }) {
  const [input, setInput] = useState("");
  const [filters, setFilters] = useState(firstPage);
  const query = api.endpoints.listCreditDepositBranches.useQuery(
    { id: bank.id, ...filters },
    { refetchOnMountOrArgChange: true },
  );
  const page = query.currentData;

  return (
    <Dialog
      testId="credit-branches-dialog"
      open
      onClose={close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="cash-branches-title"
    >
      <DialogTitle id="cash-branches-title">{bank.bankName} cash branches</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack
            data-testid="credit-branches-search-form"
            component="form"
            direction={{ xs: "column", sm: "row" }}
            gap={1}
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              setFilters({ search: input.trim(), offset: 0 });
            }}
          >
            <TextField
              data-testid="credit-branches-search-field"
              fullWidth
              label="Search branches"
              placeholder="Branch, city, state or PIN code"
              InputLabelProps={{ shrink: true }}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              inputProps={{ "data-testid": "credit-branches-search", maxLength: 100 }}
            />
            <Button data-testid="credit-branches-search-submit" type="submit" variant="contained">
              Search
            </Button>
            {input && (
              <Button
                data-testid="credit-branches-search-clear"
                onClick={() => {
                  setInput("");
                  setFilters(firstPage);
                }}
              >
                Clear
              </Button>
            )}
          </Stack>
          {query.isError ? (
            <EmptyState testId="credit-branches-error" title="Could not load cash branches">
              <Button data-testid="credit-branches-retry" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </EmptyState>
          ) : query.isFetching || !page ? (
            <Box
              data-testid="credit-branches-loading"
              role="status"
              aria-label="Loading cash branches"
            >
              <Skeleton sx={{ height: 120 }} />
            </Box>
          ) : page.items.length ? (
            <Stack
              data-testid="credit-branches-list"
              component="ul"
              spacing={1}
              sx={{ listStyle: "none", m: 0, p: 0 }}
            >
              {page.items.map(({ name, city, state, address, pinCode }, index) => (
                <Box
                  component="li"
                  key={filters.offset + index}
                  data-testid={`credit-branches-row-${filters.offset + index}`}
                  sx={{
                    borderBottom: "1px solid var(--rd-fx-border)",
                    pb: 1,
                    overflowWrap: "anywhere",
                  }}
                >
                  <Typography fontWeight={600}>{name}</Typography>
                  <Typography variant="body2">{address}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {city}, {state} {pinCode}
                  </Typography>
                </Box>
              ))}
            </Stack>
          ) : (
            <EmptyState
              testId="credit-branches-empty"
              title="No cash branches found"
              description="Try a different branch name, city, state or PIN code."
              actionLabel={filters.search ? "Clear search" : undefined}
              onAction={
                filters.search
                  ? () => {
                      setInput("");
                      setFilters(firstPage);
                    }
                  : undefined
              }
            />
          )}
          {page && (filters.offset > 0 || page.nextOffset !== null) && (
            <Stack direction="row" justifyContent="space-between">
              <Button
                data-testid="credit-branches-previous"
                disabled={filters.offset === 0 || query.isFetching}
                onClick={() => setFilters({ ...filters, offset: Math.max(0, filters.offset - 25) })}
              >
                Previous page
              </Button>
              <Button
                data-testid="credit-branches-next"
                disabled={page.nextOffset === null || query.isFetching}
                onClick={() => {
                  if (page.nextOffset !== null) setFilters({ ...filters, offset: page.nextOffset });
                }}
              >
                Next page
              </Button>
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-testid="credit-branches-close" onClick={close}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
