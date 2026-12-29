import { useLanguage } from "@rd/ui";
import type {
  GetAdminOverdueBatchApiResponse as Batch,
  PreviewAdminOverdueImportApiResponse as Preview,
} from "../api/generated-api";
import { useSalesMessages } from "./common";
import { overdueErrors } from "./messages";

export function useOverdueMessages() {
  const m = useSalesMessages();
  const { language } = useLanguage();
  return {
    ...m,
    fieldMessage: (code: string) => overdueErrors[code]?.[language] ?? m.fieldMessage(code),
    counts: (item: Batch | Preview) =>
      m.loanCounts(item.addedCount, item.updatedCount, item.unchangedCount, item.removedCount),
    date: (item: Batch | Preview) =>
      item.asOfDate
        ? item.asOfDate + " · " + (item.isCorrection ? m.correction : m.newList)
        : m.none,
  };
}
