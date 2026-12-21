import { BankMark, Button, EmptyState, SearchSelect, Stack } from "@rd/ui";
import { useListAepsBanksQuery } from "@rd/api-client";
import type { AepsBank } from "./api";

export function BankField({
  bank,
  onChange,
  error,
}: {
  bank: AepsBank | null;
  onChange: (bank: AepsBank | null) => void;
  error?: string;
}) {
  const query = useListAepsBanksQuery(undefined, { refetchOnMountOrArgChange: true });
  if (query.isError && !query.currentData) {
    return (
      <Stack alignItems="center">
        <EmptyState testId="aeps-banks-error" title="Banks unavailable" />
        <Button
          testId="aeps-banks-retry"
          size="small"
          variant="outlined"
          onClick={() => void query.refetch()}
        >
          Retry
        </Button>
      </Stack>
    );
  }

  const recent = query.currentData?.recent ?? [];
  const recentIins = new Set(recent.map(({ iin }) => iin));
  const items = (query.currentData?.items ?? []).filter(({ iin }) => !recentIins.has(iin));

  return (
    <SearchSelect
      testId="aeps-customer-bank"
      name="bank"
      label="Bank"
      disablePortal
      options={[...recent, ...items]}
      value={bank}
      onChange={onChange}
      loading={query.isLoading}
      noOptionsText="No matching banks"
      getOptionLabel={(item) => item.name}
      getOptionKey={(item) => item.iin}
      renderOption={(item) => ({
        primary: item.name,
        icon: <BankMark name={item.name} code={item.iin} size="small" />,
      })}
      groupBy={(item) => (recentIins.has(item.iin) ? "Recent" : "Banks")}
      error={Boolean(error)}
      helperText={error}
    />
  );
}
