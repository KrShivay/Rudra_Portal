import { useState } from "react";
import { DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { api } from "@rd/api-client";
import { useLanguage } from "@rd/platform";
import { Button, Dialog, Stack, Typography } from "@rd/ui";
import { settlementMessages } from "./messages";

export function BankDirectory({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (ifsc: string) => void;
}) {
  const { language } = useLanguage();
  const msg = settlementMessages[language];
  const [bankId, setBank] = useState("");
  const [stateId, setState] = useState("");
  const [districtId, setDistrict] = useState("");
  const [branchId, setBranch] = useState("");
  const banks = api.endpoints.listSettlementBanks.useQuery();
  const states = api.endpoints.listSettlementBankStates.useQuery({ bankId }, { skip: !bankId });
  const districts = api.endpoints.listSettlementBankDistricts.useQuery(
    { bankId, stateId },
    { skip: !stateId },
  );
  const branches = api.endpoints.listSettlementBankBranches.useQuery(
    { bankId, stateId, districtId },
    { skip: !districtId },
  );
  const branch = branches.currentData?.items.find(({ id }) => id === branchId);
  const levels = [
    {
      label: msg.bank,
      value: bankId,
      query: banks,
      change: (id: string) => {
        setBank(id);
        setState("");
        setDistrict("");
        setBranch("");
      },
    },
    {
      label: msg.state,
      value: stateId,
      query: states,
      change: (id: string) => {
        setState(id);
        setDistrict("");
        setBranch("");
      },
    },
    {
      label: msg.district,
      value: districtId,
      query: districts,
      change: (id: string) => {
        setDistrict(id);
        setBranch("");
      },
    },
    { label: msg.branch, value: branchId, query: branches, change: setBranch },
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      aria-labelledby="settlement-directory-title"
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id="settlement-directory-title">{msg.findIfsc}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {levels.map(({ label, value, query, change }, index) => (
            <Stack key={label} spacing={0.5}>
              <TextField
                select
                id={`settlement-directory-${index}`}
                label={label}
                value={value}
                SelectProps={{ native: true }}
                InputLabelProps={{ shrink: true }}
                disabled={!query.currentData?.items.length}
                onChange={(event) => change(event.target.value)}
              >
                <option value="" />
                {(query.currentData?.items ?? []).map(({ id, name }) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </TextField>
              {query.isError && <Button onClick={() => void query.refetch()}>{msg.retry}</Button>}
              {query.isFetching && <Typography role="status">{msg.loadingDirectory}</Typography>}
              {query.currentData?.items.length === 0 && (
                <Typography>{msg.emptyDirectory}</Typography>
              )}
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{msg.cancel}</Button>
        <Button
          variant="contained"
          disabled={!branch}
          onClick={() => branch && onSelect(branch.ifsc)}
        >
          {msg.useIfsc}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
