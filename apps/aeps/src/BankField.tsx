import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import { Button, EmptyState, SearchSelect, Stack } from "@rd/ui";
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
        <EmptyState title="Banks unavailable" />
        <Button size="small" variant="outlined" onClick={() => void query.refetch()}>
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
        icon: <AccountBalanceOutlined fontSize="small" />,
      })}
      groupBy={(item) => (recentIins.has(item.iin) ? "Recent" : "Banks")}
      error={Boolean(error)}
      helperText={error}
    />
  );
}
