import { useId, useState } from "react";
import { LinearProgress, MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import {
  Box,
  Button,
  DataTable,
  DetailDrawer,
  PageHeader,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
} from "@rd/ui";
import {
  useCreateAdminI18NLocaleMutation,
  useGetAdminI18NLocaleCompletenessQuery,
  useListAdminI18NLocalesQuery,
  useUpdateAdminI18NLocaleMutation,
  type ListAdminI18NLocalesApiResponse,
} from "../api/generated-api";
import { ActionDialog, field, QueryError } from "../forms";
import { describeError, messages as m } from "../messages";
import { showOutcome } from "../outcome";
import { useLocalTable } from "../table-helpers";
import { TranslatorView } from "./translator";

type LocaleItem = ListAdminI18NLocalesApiResponse[number];
const statusBadge = { draft: "pending", enabled: "success", disabled: "neutral" } as const;
const localeStatusOptions = (["draft", "enabled", "disabled"] as const).map((value) => ({
  value,
  label: m.i18nStatusLabels[value],
}));

function NamespaceCompleteness({ tag }: { tag: string }) {
  const query = useGetAdminI18NLocaleCompletenessQuery(
    { tag },
    { refetchOnMountOrArgChange: true },
  );
  return (
    <Stack spacing={1.5}>
      {query.isLoading && <Typography role="status">{m.loading}</Typography>}
      {query.isError && <QueryError error={query.error} retry={query.refetch} />}
      {query.data && query.data.namespaces.length === 0 && <Typography>{m.i18nNoKeys}</Typography>}
      {query.data && query.data.namespaces.length > 0 && (
        <Stack spacing={1.5}>
          {query.data.namespaces.map((ns) => (
            <Stack key={ns.namespace} spacing={0.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="body2" sx={monoSx}>
                  {ns.namespace}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {`${ns.translatedKeys} / ${ns.totalKeys} (${ns.completenessPercent}%)`}
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={ns.completenessPercent}
                aria-label={`${ns.namespace} completeness`}
              />
            </Stack>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

export default function LanguagesPage({ canManage }: { canManage: boolean }) {
  const searchId = useId();
  const localesQuery = useListAdminI18NLocalesQuery(undefined, { refetchOnMountOrArgChange: true });
  const [createLocale] = useCreateAdminI18NLocaleMutation();
  const [updateLocale] = useUpdateAdminI18NLocaleMutation();

  const [translatorLocale, setTranslatorLocale] = useState<string | null>(null);
  const [completenessTag, setCompletenessTag] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<{
    item: LocaleItem;
    nextStatus: "enabled" | "disabled";
  } | null>(null);

  const locales = localesQuery.data ?? [];
  const table = useLocalTable<LocaleItem>({
    rows: localesQuery.data,
    getStatus: (item) => item.status,
    getSearchText: (item) => [item.tag, item.englishName, item.nativeName, item.script].join(" "),
    testId: "admin-languages-table",
  });

  if (translatorLocale) {
    return (
      <Stack spacing={2}>
        <PageHeader title={m.languages} />
        <TranslatorView
          locales={locales}
          locale={translatorLocale}
          onLocaleChange={setTranslatorLocale}
          canManage={canManage}
          onBack={() => setTranslatorLocale(null)}
        />
      </Stack>
    );
  }

  return (
    <Stack spacing={2} data-testid="admin-languages-screen">
      <PageHeader
        title={m.languages}
        actions={
          canManage && (
            <Button
              variant="contained"
              testId="admin-languages-add"
              onClick={() => setCreateOpen(true)}
            >
              {m.i18nAddLocale}
            </Button>
          )
        }
      />

      <DataTable
        title={m.languages}
        testId="admin-languages-table"
        columns={[
          m.i18nTag,
          m.i18nNativeName,
          m.i18nDirection,
          m.status,
          m.i18nCompleteness,
          m.actions,
        ]}
        showCompactToggle
        loading={localesQuery.isLoading}
        error={localesQuery.isError ? describeError(localesQuery.error).text : undefined}
        onRetry={() => void localesQuery.refetch()}
        retryLabel={m.retry}
        empty={
          table.matches.length === 0
            ? locales.length > 0
              ? "No languages match these filters."
              : localesQuery.data
                ? m.i18nNoLocales
                : undefined
            : undefined
        }
        emptyDescription={
          locales.length > 0
            ? "Change or clear the filters to see more results."
            : canManage
              ? "Add a language to start translating."
              : "Languages appear here once they are configured."
        }
        emptyAction={
          locales.length > 0 && table.hasActiveFilters ? (
            <Button
              data-testid="admin-languages-clear-filters"
              size="small"
              variant="outlined"
              onClick={table.clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: "Filter languages",
          testId: "languages-filters",
          hasActiveFilters: table.hasActiveFilters,
          onClear: table.clearFilters,
          children: (
            <>
              <TextField
                data-testid="admin-languages-search"
                id={searchId}
                label={m.search}
                type="search"
                size="small"
                autoComplete="off"
                value={table.term}
                onChange={(event) => table.setTerm(event.target.value)}
                sx={{ minWidth: { sm: 240 }, width: { xs: "100%", sm: 280 } }}
              />
              <StatusFilters
                options={localeStatusOptions}
                value={table.status}
                onChange={table.setStatus}
              />
            </>
          ),
        }}
        pagination={table.pagination}
      >
        {table.pagedRows.map((item) => {
          const completeness = item.completenessPercent ?? 0;
          const canEnable = item.tag === "en" || completeness >= item.minCompleteness;
          const isEnabled = item.status === "enabled";
          const nextStatus = isEnabled ? "disabled" : "enabled";
          return (
            <TableRow key={item.tag} hover>
              <TableCell component="th" scope="row" sx={monoSx}>
                {item.tag}
              </TableCell>
              <TableCell>
                <Stack>
                  <Typography variant="body2">{item.nativeName}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {`${item.englishName} · ${item.script}`}
                  </Typography>
                </Stack>
              </TableCell>
              <TableCell>{item.direction.toUpperCase()}</TableCell>
              <TableCell>
                <StatusBadge
                  status={statusBadge[item.status]}
                  label={m.i18nStatusLabels[item.status]}
                />
              </TableCell>
              <TableCell sx={{ minWidth: 180 }}>
                <Stack spacing={0.5}>
                  <Typography variant="body2">{`${completeness}%`}</Typography>
                  <LinearProgress
                    variant="determinate"
                    value={completeness}
                    aria-label={`${item.tag} completeness`}
                  />
                  {!isEnabled && !canEnable && (
                    <Typography variant="caption" color="text.secondary">
                      {m.i18nGateBlocked(item.minCompleteness, completeness)}
                    </Typography>
                  )}
                </Stack>
              </TableCell>
              <TableCell>
                <Stack direction="row" gap={0.5} sx={{ whiteSpace: "nowrap" }}>
                  <Button
                    data-testid="admin-languages-translate"
                    size="small"
                    variant="outlined"
                    onClick={() => setTranslatorLocale(item.tag)}
                  >
                    {m.i18nTranslate}
                  </Button>
                  <Button
                    data-testid="admin-languages-namespaces"
                    size="small"
                    variant="outlined"
                    onClick={() =>
                      setCompletenessTag((prev) => (prev === item.tag ? null : item.tag))
                    }
                  >
                    {m.i18nNamespaces}
                  </Button>
                  {canManage && item.tag !== "en" && (
                    <Button
                      data-testid="admin-languages-toggle"
                      size="small"
                      variant="outlined"
                      disabled={!isEnabled && !canEnable}
                      onClick={() => setToggleTarget({ item, nextStatus })}
                    >
                      {isEnabled ? m.disable : m.enable}
                    </Button>
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          );
        })}
      </DataTable>

      <DetailDrawer
        open={Boolean(completenessTag)}
        onClose={() => setCompletenessTag(null)}
        title={completenessTag ? `${m.i18nNamespaces} · ${completenessTag}` : m.i18nNamespaces}
      >
        {completenessTag && <NamespaceCompleteness tag={completenessTag} />}
      </DetailDrawer>

      {createOpen && (
        <ActionDialog
          title={m.i18nAddLocale}
          label={m.save}
          twoColumns
          close={() => setCreateOpen(false)}
          submit={async (data) => {
            const chain = field(data, "fallbackChain")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
            await createLocale({
              body: {
                tag: field(data, "tag").trim(),
                englishName: field(data, "englishName").trim(),
                nativeName: field(data, "nativeName").trim(),
                script: field(data, "script").trim(),
                direction: field(data, "direction") === "rtl" ? "rtl" : "ltr",
                fallbackChain: chain.length > 0 ? chain : ["en"],
                minCompleteness: Number(field(data, "minCompleteness") || 80),
              },
            }).unwrap();
            setCreateOpen(false);
            showOutcome({
              severity: "success",
              title: m.i18nAddLocale,
              message: m.i18nLocaleCreated,
            });
            void localesQuery.refetch();
          }}
        >
          {(fields) => (
            <>
              <TextField
                data-testid="admin-languages-tag"
                name="tag"
                label={m.i18nTag}
                required
                error={fields.includes("tag")}
                placeholder="mr"
              />
              <TextField
                data-testid="admin-languages-english-name"
                name="englishName"
                label={m.i18nEnglishName}
                required
                error={fields.includes("englishName")}
                placeholder="Marathi"
              />
              <TextField
                data-testid="admin-languages-native-name"
                name="nativeName"
                label={m.i18nNativeName}
                required
                error={fields.includes("nativeName")}
                placeholder="मराठी"
              />
              <TextField
                data-testid="admin-languages-script"
                name="script"
                label={m.i18nScript}
                required
                error={fields.includes("script")}
                placeholder="Deva"
              />
              <TextField
                data-testid="admin-languages-direction"
                select
                name="direction"
                label={m.i18nDirection}
                defaultValue="ltr"
              >
                <MenuItem data-testid="admin-languages-direction-ltr" value="ltr">
                  LTR
                </MenuItem>
                <MenuItem data-testid="admin-languages-direction-rtl" value="rtl">
                  RTL
                </MenuItem>
              </TextField>
              <TextField
                data-testid="admin-languages-min-completeness"
                name="minCompleteness"
                type="number"
                label={m.i18nMinCompleteness}
                defaultValue={80}
                inputProps={{ min: 0, max: 100 }}
              />
              <Box sx={{ gridColumn: "1 / -1" }}>
                <TextField
                  data-testid="admin-languages-fallback-chain"
                  fullWidth
                  name="fallbackChain"
                  label={m.i18nFallbackChain}
                  defaultValue="en"
                />
              </Box>
            </>
          )}
        </ActionDialog>
      )}

      {toggleTarget && (
        <ActionDialog
          title={
            toggleTarget.nextStatus === "enabled"
              ? m.i18nEnableConfirm(toggleTarget.item.nativeName, toggleTarget.item.tag)
              : m.i18nDisableConfirm(toggleTarget.item.nativeName, toggleTarget.item.tag)
          }
          label={toggleTarget.nextStatus === "enabled" ? m.enable : m.disable}
          close={() => setToggleTarget(null)}
          submit={async () => {
            await updateLocale({
              tag: toggleTarget.item.tag,
              body: { status: toggleTarget.nextStatus },
            }).unwrap();
            setToggleTarget(null);
            showOutcome({
              severity: "success",
              title: toggleTarget.nextStatus === "enabled" ? m.enable : m.disable,
              message: m.i18nLocaleUpdated,
            });
            void localesQuery.refetch();
          }}
        />
      )}
    </Stack>
  );
}
