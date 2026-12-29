import { useEffect, useRef, useState } from "react";
import {
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { Client, SalesError } from "../api";
import type { SalesTeamListApiResponse } from "../api/generated-api";
import type { Messages } from "../messages";
import { ErrorState } from "./States";

type TeamMember = SalesTeamListApiResponse["items"][number];

export function EmployeePicker({
  client,
  m,
  value,
  onChange,
  error,
  testIdPrefix,
  excludeId,
  filter = false,
}: {
  client: Client;
  m: Messages;
  value: string;
  onChange: (employeeId: string) => void;
  error?: string;
  testIdPrefix: string;
  excludeId?: string;
  filter?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [items, setItems] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<SalesError>();
  const reqRef = useRef(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = search.trim();
      setDebounced(trimmed.length >= 2 ? trimmed : "");
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const reqId = ++reqRef.current;
    setLoading(true);
    setFailure(undefined);
    void client
      .teamList({
        status: filter ? "all" : "active",
        search: debounced || undefined,
        limit: 50,
        offset: 0,
      })
      .then(
        (res) => {
          if (reqRef.current !== reqId) return;
          setItems(res.items);
        },
        (err: SalesError) => {
          if (reqRef.current !== reqId) return;
          setFailure(err);
        },
      )
      .finally(() => {
        if (reqRef.current === reqId) setLoading(false);
      });
  }, [client, debounced, filter, retry]);

  const candidates = items.filter((item) => item.employeeId !== excludeId);

  return (
    <Stack spacing={1.5} data-testid={`${testIdPrefix}-picker`}>
      <TextField
        data-testid={`${testIdPrefix}-search-field`}
        label={filter ? m.team.searchLabel : m.lead.pickerSearch}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={m.lead.pickerPlaceholder}
        autoComplete="off"
        inputProps={{ "data-testid": `${testIdPrefix}-search`, style: { minHeight: 28 } }}
        size="small"
      />
      {failure && (
        <ErrorState
          testId={`${testIdPrefix}-error`}
          retryTestId={`${testIdPrefix}-retry`}
          error={failure}
          m={m}
          onRetry={() => setRetry((n) => n + 1)}
        />
      )}
      <FormControl fullWidth error={Boolean(error)}>
        <InputLabel id={`${testIdPrefix}-select-label`}>
          {filter ? m.leads.owner : m.lead.newOwner}
        </InputLabel>
        <Select
          data-testid={`${testIdPrefix}-select-field`}
          labelId={`${testIdPrefix}-select-label`}
          label={filter ? m.leads.owner : m.lead.newOwner}
          value={value}
          onChange={(e) => onChange(String(e.target.value))}
          SelectDisplayProps={{
            ...({ "data-testid": `${testIdPrefix}-select` } as Record<string, string>),
            style: { minHeight: 28, display: "flex", alignItems: "center" },
          }}
        >
          {filter && value && !candidates.some((item) => item.employeeId === value) && (
            <MenuItem value={value} disabled data-testid={`${testIdPrefix}-current`}>
              {m.leads.owner} ({value})
            </MenuItem>
          )}
          <MenuItem sx={{ minHeight: 44 }} value="" data-testid={`${testIdPrefix}-option-empty`}>
            <em>{loading ? m.loading : filter ? m.all : m.lead.newOwnerRequired}</em>
          </MenuItem>
          {candidates.map((member) => (
            <MenuItem
              key={member.employeeId}
              value={member.employeeId}
              disabled={!filter && member.relation === "tail"}
              data-testid={`${testIdPrefix}-option-${member.employeeId}`}
              sx={{ minHeight: 44, gap: 1, flexWrap: "wrap" }}
            >
              <span>
                {member.name} ({member.employeeCode}) — {member.levelLabel}
              </span>
              {member.relation === "tail" && <Chip size="small" label={m.viewOnly} />}
            </MenuItem>
          ))}
        </Select>
        {error && (
          <Typography variant="caption" color="error" role="alert" sx={{ mt: 0.5, mx: 1.5 }}>
            {error}
          </Typography>
        )}
        {!loading && !failure && candidates.length === 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, mx: 1.5 }}>
            {filter ? m.joiners.noEmployees : m.lead.pickerEmpty}
          </Typography>
        )}
      </FormControl>
    </Stack>
  );
}
