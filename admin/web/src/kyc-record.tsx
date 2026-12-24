import { useCallback } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { Skeleton } from "@mui/material";
import { KycRecordView, Stack } from "@rd/ui";
import { api, useGetAdminAgentsV1ByIdKycQuery } from "./api/generated-api";
import { decodeBase64Blob, QueryError } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

// Core supplies the sections, labels and documents; this view renders whatever comes back.
// Each document is fetched on demand and every fetch is audited by the API, so no cache reuse.
export function AgentKycRecord({ agentId }: { agentId: string }) {
  const query = useGetAdminAgentsV1ByIdKycQuery(agentId ? { id: agentId } : skipToken);
  const dispatch = useAdminDispatch();
  const loadDocument = useCallback(
    async (documentId: string) => {
      const file = await dispatch(
        api.endpoints.getAdminAgentsV1ByIdKycDocumentsAndDocumentId.initiate(
          { id: agentId, documentId },
          { subscribe: false, forceRefetch: true },
        ),
      ).unwrap();
      return decodeBase64Blob(file.contentBase64, file.contentType);
    },
    [agentId, dispatch],
  );
  if (query.isError)
    return (
      <QueryError
        testId="admin-agent-kyc-error"
        error={query.error}
        retry={() => void query.refetch()}
      />
    );
  if (!query.currentData) {
    return (
      <Stack role="status" aria-label={m.loading} spacing={2} data-testid="admin-agent-kyc-loading">
        <Skeleton variant="rounded" animation={false} height={104} />
        <Skeleton variant="rounded" animation={false} height={144} />
      </Stack>
    );
  }
  return <KycRecordView record={query.currentData} loadDocument={loadDocument} mediaViewer />;
}
