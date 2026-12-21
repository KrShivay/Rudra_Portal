import { useCallback } from "react";
import { useDispatch } from "react-redux";
import { Link, useParams } from "react-router-dom";
import { Skeleton } from "@mui/material";
import {
  downloadKycDocumentFile,
  useGetAgentKycRecordQuery,
  useGetPartnerKycRecordQuery,
  type createApiStore,
} from "@rd/api-client";
import { Alert, Button, KycRecordView, PageHeader, Panel, Stack } from "@rd/ui";

type Dispatch = ReturnType<typeof createApiStore>["dispatch"];

function useLoadDocument(partnerId?: string) {
  const dispatch = useDispatch<Dispatch>();
  return useCallback(
    (documentId: string, signal: AbortSignal) => {
      const controller = new AbortController();
      signal.addEventListener("abort", () => controller.abort(), { once: true });
      return dispatch(downloadKycDocumentFile(documentId, controller, partnerId));
    },
    [dispatch, partnerId],
  );
}

type RecordQuery = {
  data?: Parameters<typeof KycRecordView>[0]["record"];
  isError: boolean;
  refetch: () => unknown;
};
function RecordBody({ query, partnerId }: { query: RecordQuery; partnerId?: string }) {
  const loadDocument = useLoadDocument(partnerId);
  if (query.isError)
    return (
      <Alert
        severity="error"
        action={
          // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <Button onClick={() => void query.refetch()}>Retry</Button>
        }
      >
        The KYC record is unavailable. Try again.
      </Alert>
    );
  if (!query.data) return <Skeleton role="status" aria-label="Loading KYC record" height={96} />;
  return <KycRecordView record={query.data} loadDocument={loadDocument} />;
}

// Shown on /kyc once KYC has a result (verified, rejected or re-KYC due).
export function KycOwnRecord() {
  const query = useGetAgentKycRecordQuery();
  return (
    <Panel title="My KYC record" description="Details and documents captured at onboarding.">
      <RecordBody query={query} />
    </Panel>
  );
}

export function Component() {
  const { id } = useParams();
  const query = useGetPartnerKycRecordQuery({ id: id ?? "" }, { skip: !id });
  return (
    <Stack sx={{ gap: 2 }}>
      <PageHeader title="Partner KYC record" />
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <Button component={Link} to="/kyc" sx={{ alignSelf: "start" }}>
        Back to KYC
      </Button>
      <RecordBody query={query} partnerId={id} />
    </Stack>
  );
}
