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
      hint: !bankId ? msg.chooseBankFirst : undefined,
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
      hint: !stateId ? msg.chooseStateFirst : undefined,
      change: (id: string) => {
        setDistrict(id);
        setBranch("");
      },
    },
    {
      label: msg.branch,
      value: branchId,
      query: branches,
      hint: !districtId ? msg.chooseDistrictFirst : undefined,
      change: setBranch,
    },
  ];

  return (
    <Dialog
      testId="settlement-directory-dialog"
      open
      onClose={onClose}
      aria-labelledby="settlement-directory-title"
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id="settlement-directory-title">{msg.findIfsc}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography
            variant="body2"
            color="text.secondary"
            data-testid="settlement-directory-order"
          >
            {msg.directoryOrder}
          </Typography>
          {levels.map(({ label, value, query, hint, change }, index) => (
            <Stack key={label} spacing={0.5}>
              <TextField
                data-testid={`settlement-directory-select-${index}`}
                inputProps={{ "data-testid": `settlement-directory-field-${index}` }}
                select
                id={`settlement-directory-${index}`}
                label={label}
                value={value}
                SelectProps={{ native: true }}
                InputLabelProps={{ shrink: true }}
                helperText={hint}
                disabled={!query.currentData?.items.length}
                onChange={(event) => change(event.target.value)}
              >
                <option data-testid={`settlement-directory-option-${index}-empty`} value="" />
                {(query.currentData?.items ?? []).map(({ id, name }) => (
                  <option data-testid={`settlement-directory-option-${id}`} value={id} key={id}>
                    {name}
                  </option>
                ))}
              </TextField>
              {query.isError && (
                <Button
                  testId={`settlement-directory-retry-${index}`}
                  onClick={() => void query.refetch()}
                >
                  {msg.retry}
                </Button>
              )}
              {query.isFetching && (
                <Typography data-testid={`settlement-directory-loading-${index}`} role="status">
                  {msg.loadingDirectory}
                </Typography>
              )}
              {query.currentData?.items.length === 0 && (
                <Typography>{msg.emptyDirectory}</Typography>
              )}
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button testId="settlement-directory-cancel" onClick={onClose}>
          {msg.cancel}
        </Button>
        <Button
          testId="settlement-directory-use-ifsc"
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
