import { useState } from "react";
import {
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import {
  Alert,
  Box,
  Button,
  EmptyState,
  Chip,
  Panel,
  Stack,
  StatusBadge,
  Typography,
  useToast,
} from "@rd/ui";
import {
  useCreateAdminI18NPackMutation,
  useDiffAdminI18NPacksQuery,
  useExportAdminI18NLocaleSideBySideQuery,
  useGetAdminI18NPackQuery,
  useListAdminI18NPacksQuery,
  usePublishAdminI18NPackMutation,
  useRetireAdminI18NPackMutation,
  useUpdateAdminI18NPackMutation,
  type ListAdminI18NLocalesApiResponse,
} from "../api/generated-api";
import { ActionDialog, QueryError, useSubmission } from "../forms";
import { messages as m } from "../messages";
import { showOutcome } from "../outcome";
import {
  extractPlaceholders,
  formatPlural,
  parsePlural,
  PLURAL_CATEGORIES,
  validateIcu,
} from "./icu";
import { I18nPublishDialog } from "./publish-dialog";

type FilterMode = "missing" | "changed" | "all";
const packStatusBadge = { draft: "pending", published: "success", retired: "neutral" } as const;

export function TranslatorView({
  locales,
  locale,
  onLocaleChange,
  canManage,
  onBack,
}: {
  locales: ListAdminI18NLocalesApiResponse;
  locale: string;
  onLocaleChange: (tag: string) => void;
  canManage: boolean;
  onBack: () => void;
}) {
  const toast = useToast();
  const [selectedNs, setSelectedNs] = useState<string>("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [pluralKey, setPluralKey] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [retireId, setRetireId] = useState<string | null>(null);

  const exportQuery = useExportAdminI18NLocaleSideBySideQuery(
    { tag: locale },
    { refetchOnMountOrArgChange: true },
  );
  const namespaces = exportQuery.data?.namespaces ?? [];
  const activeNs =
    namespaces.find((ns) => ns.namespace === selectedNs)?.namespace ??
    namespaces[0]?.namespace ??
    "";

  const packsQuery = useListAdminI18NPacksQuery(
    { locale, namespace: activeNs },
    { skip: !activeNs, refetchOnMountOrArgChange: true },
  );
  const draftPack = packsQuery.data?.find((p) => p.status === "draft");
  const publishedPack = packsQuery.data?.find((p) => p.status === "published");
  const activePack = draftPack ?? publishedPack;

  const draftDetail = useGetAdminI18NPackQuery(
    { id: draftPack?.id ?? "" },
    { skip: !draftPack, refetchOnMountOrArgChange: true },
  );
  const diffQuery = useDiffAdminI18NPacksQuery(
    { fromId: publishedPack?.id, toId: draftPack?.id ?? "" },
    { skip: !publishOpen || !draftPack, refetchOnMountOrArgChange: true },
  );

  const [createPack] = useCreateAdminI18NPackMutation();
  const [updatePack] = useUpdateAdminI18NPackMutation();
  const [publishPack] = usePublishAdminI18NPackMutation();
  const [retirePack] = useRetireAdminI18NPackMutation();
  const saveSubmission = useSubmission();

  const currentLocale = locales.find((l) => l.tag === locale);
  const direction = currentLocale?.direction ?? "ltr";
  const entries = namespaces.find((ns) => ns.namespace === activeNs)?.entries ?? [];

  function baseValue(key: string, exportedValue: string | null) {
    if (draftPack && draftDetail.data) {
      return draftDetail.data.body[key] ?? exportedValue ?? "";
    }
    return exportedValue ?? "";
  }

  function currentValue(key: string, exportedValue: string | null) {
    return key in edits ? edits[key] : baseValue(key, exportedValue);
  }

  const sortedEntries = [...entries].sort((a, b) =>
    a.missing === b.missing ? 0 : a.missing ? -1 : 1,
  );
  const visibleEntries = sortedEntries.filter((entry) => {
    const val = currentValue(entry.key, entry.value);
    const isChanged = entry.key in edits && edits[entry.key] !== baseValue(entry.key, entry.value);
    if (filter === "missing") return entry.missing && !val.trim();
    if (filter === "changed") return isChanged;
    return true;
  });

  const validationErrors = new Map<string, string>();
  for (const entry of entries) {
    const val = currentValue(entry.key, entry.value);
    const err = validateIcu(val, entry.en);
    if (err) validationErrors.set(entry.key, err);
  }
  const hasEdits = Object.entries(edits).some(
    ([key, val]) => val !== baseValue(key, entries.find((e) => e.key === key)?.value ?? null),
  );

  function resetContext(nextLocale?: string, nextNs?: string) {
    setEdits({});
    setPluralKey(null);
    if (nextLocale !== undefined) onLocaleChange(nextLocale);
    if (nextNs !== undefined) setSelectedNs(nextNs);
  }

  async function handleSaveDraft() {
    if (!activeNs) return;
    await saveSubmission.run(async () => {
      const body: Record<string, string> = {};
      for (const entry of entries) {
        const val = currentValue(entry.key, entry.value);
        if (val.trim()) body[entry.key] = val;
      }
      if (draftPack) {
        await updatePack({
          id: draftPack.id,
          body: { body, expectedChecksum: draftDetail.data?.checksum ?? draftPack.checksum },
        }).unwrap();
      } else {
        await createPack({ body: { namespace: activeNs, locale, body } }).unwrap();
      }
      setEdits({});
      toast.notify({ severity: "success", message: m.i18nDraftSaved });
      void packsQuery.refetch();
      void exportQuery.refetch();
    });
  }

  async function handlePublish() {
    if (!draftPack) return;
    await publishPack({
      id: draftPack.id,
      body: { expectedCurrentVersion: publishedPack?.version ?? null },
    }).unwrap();
    setPublishOpen(false);
    showOutcome({ severity: "success", title: m.i18nPublish, message: m.i18nPublished });
    void packsQuery.refetch();
    void exportQuery.refetch();
  }

  async function handleRetire() {
    if (!retireId) return;
    await retirePack({ id: retireId }).unwrap();
    setRetireId(null);
    showOutcome({ severity: "success", title: m.i18nRetire, message: m.i18nRetired });
    void packsQuery.refetch();
    void exportQuery.refetch();
  }

  return (
    <Stack spacing={2}>
      <Panel
        title={m.i18nTranslate}
        actions={
          <Button data-testid="admin-translation-back" variant="outlined" onClick={onBack}>
            {m.i18nBackToList}
          </Button>
        }
      >
        <Stack direction="row" flexWrap="wrap" gap={1.5} alignItems="center">
          <TextField
            data-testid="admin-translation-locale"
            select
            size="small"
            label={m.i18nLocale}
            value={locale}
            onChange={(e) => resetContext(e.target.value)}
            sx={{ minWidth: 180 }}
          >
            {locales.map((item) => (
              <MenuItem
                data-testid={`admin-translation-locale-option-${item.tag.toLowerCase()}`}
                key={item.tag}
                value={item.tag}
              >
                {`${item.nativeName} (${item.tag})`}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            data-testid="admin-translation-namespace"
            select
            size="small"
            label={m.i18nNamespace}
            value={activeNs}
            onChange={(e) => resetContext(undefined, e.target.value)}
            sx={{ minWidth: 180 }}
            disabled={namespaces.length === 0}
          >
            {namespaces.map((ns) => (
              <MenuItem
                data-testid={`admin-translation-namespace-option-${ns.namespace.toLowerCase().replace(/[._]/g, "-")}`}
                key={ns.namespace}
                value={ns.namespace}
              >
                {ns.namespace}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            data-testid="admin-translation-filter"
            select
            size="small"
            label={m.i18nFilter}
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterMode)}
            sx={{ minWidth: 140 }}
          >
            <MenuItem data-testid="admin-translation-filter-missing" value="missing">
              {m.i18nFilterMissing}
            </MenuItem>
            <MenuItem data-testid="admin-translation-filter-changed" value="changed">
              {m.i18nFilterChanged}
            </MenuItem>
            <MenuItem data-testid="admin-translation-filter-all" value="all">
              {m.i18nFilterAll}
            </MenuItem>
          </TextField>

          {activePack && (
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2">{`v${activePack.version}`}</Typography>
              <StatusBadge
                status={packStatusBadge[activePack.status]}
                label={m.i18nStatusLabels[activePack.status]}
              />
            </Stack>
          )}

          {canManage && activeNs && (
            <Stack direction="row" gap={1} sx={{ marginInlineStart: { sm: "auto" } }}>
              <Button
                data-testid="admin-translation-save-draft"
                variant="contained"
                disabled={!hasEdits || validationErrors.size > 0 || saveSubmission.busy}
                onClick={() => void handleSaveDraft()}
              >
                {m.i18nSaveDraft}
              </Button>
              {draftPack && (
                <Button
                  data-testid="admin-translation-publish"
                  variant="outlined"
                  disabled={hasEdits || validationErrors.size > 0}
                  onClick={() => setPublishOpen(true)}
                >
                  {m.i18nPublish}
                </Button>
              )}
              {activePack && (
                <Button
                  data-testid="admin-translation-retire"
                  variant="outlined"
                  onClick={() => setRetireId(activePack.id)}
                >
                  {m.i18nRetire}
                </Button>
              )}
            </Stack>
          )}
        </Stack>

        {saveSubmission.error && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {saveSubmission.error.text}
          </Alert>
        )}
        {exportQuery.isError && (
          <Box sx={{ mt: 1.5 }}>
            <QueryError error={exportQuery.error} retry={exportQuery.refetch} />
          </Box>
        )}
        {exportQuery.isLoading && (
          <Typography role="status" sx={{ mt: 1.5 }}>
            {m.loading}
          </Typography>
        )}
      </Panel>

      {!exportQuery.isLoading && !exportQuery.isError && (
        <TableContainer
          role="region"
          aria-label={m.i18nTranslate}
          tabIndex={0}
          sx={{
            border: 1,
            borderColor: "var(--rd-fx-border)",
            borderRadius: 1,
            overflowX: "auto",
            "&:focus-visible": {
              outline: "2px solid var(--rd-fx-brand-text)",
              outlineOffset: -2,
            },
          }}
        >
          <Table size="small" aria-label="Translation entries">
            <TableHead>
              <TableRow>
                <TableCell scope="col">{m.i18nKey}</TableCell>
                <TableCell scope="col">{m.i18nEnglish}</TableCell>
                <TableCell scope="col">{`${m.i18nTarget} (${locale})`}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleEntries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3}>
                    <EmptyState
                      testId="admin-translation-empty"
                      title={m.i18nNoKeys}
                      description="Try changing the search or selecting a different namespace."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                visibleEntries.map((entry) => {
                  const val = currentValue(entry.key, entry.value);
                  const placeholders = extractPlaceholders(entry.en);
                  const icuError = validationErrors.get(entry.key);
                  const pluralData = parsePlural(entry.en) ?? parsePlural(val);
                  const pluralOpen = pluralKey === entry.key && Boolean(pluralData);
                  return (
                    <TableRow key={entry.key}>
                      <TableCell
                        component="th"
                        scope="row"
                        sx={{ verticalAlign: "top", minWidth: 200 }}
                      >
                        <Stack spacing={0.5}>
                          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                            <Typography variant="body2" sx={{ fontFamily: "monospace" }}>
                              {entry.key}
                            </Typography>
                            {entry.missing && (
                              <StatusBadge status="pending" label={m.i18nMissingBadge} />
                            )}
                          </Stack>
                          {placeholders.length > 0 && (
                            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                              {placeholders.map((p) => (
                                <Chip key={p} size="small" label={`{${p}}`} />
                              ))}
                            </Stack>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ verticalAlign: "top", minWidth: 220 }}>{entry.en}</TableCell>
                      <TableCell sx={{ verticalAlign: "top", minWidth: 280 }}>
                        {canManage ? (
                          <Stack spacing={1}>
                            <TextField
                              data-testid="admin-translation-value"
                              size="small"
                              fullWidth
                              multiline
                              value={val}
                              error={Boolean(icuError)}
                              helperText={icuError}
                              inputProps={{
                                "aria-label": `${entry.key} translation`,
                                dir: direction,
                              }}
                              onChange={(e) =>
                                setEdits((prev) => ({ ...prev, [entry.key]: e.target.value }))
                              }
                            />
                            {pluralData && (
                              <Box>
                                <Button
                                  data-testid="admin-translation-edit-plurals"
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    setPluralKey((prev) => (prev === entry.key ? null : entry.key))
                                  }
                                >
                                  {m.i18nPluralEditor}
                                </Button>
                                {pluralOpen && (
                                  <Stack spacing={1} sx={{ mt: 1 }}>
                                    {PLURAL_CATEGORIES.map((cat) => {
                                      const activePlural = parsePlural(val) ?? {
                                        variable: pluralData.variable,
                                        forms: {},
                                      };
                                      return (
                                        <TextField
                                          data-testid={`admin-translation-plural-form-${cat}`}
                                          key={cat}
                                          size="small"
                                          label={`${entry.key} (${cat})`}
                                          value={activePlural.forms[cat] ?? ""}
                                          inputProps={{ dir: direction }}
                                          onChange={(e) => {
                                            const nextForms = {
                                              ...activePlural.forms,
                                              [cat]: e.target.value,
                                            };
                                            setEdits((prev) => ({
                                              ...prev,
                                              [entry.key]: formatPlural(
                                                pluralData.variable,
                                                nextForms,
                                              ),
                                            }));
                                          }}
                                        />
                                      );
                                    })}
                                  </Stack>
                                )}
                              </Box>
                            )}
                          </Stack>
                        ) : (
                          <Typography dir={direction}>{val || "—"}</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {publishOpen && draftPack && (
        <I18nPublishDialog
          namespace={activeNs}
          locale={locale}
          version={draftPack.version}
          diff={diffQuery.data}
          loading={diffQuery.isFetching}
          error={diffQuery.isError}
          close={() => setPublishOpen(false)}
          publish={handlePublish}
        />
      )}

      {retireId && activePack && (
        <ActionDialog
          title={m.i18nRetireConfirm(activeNs, locale, activePack.version)}
          label={m.i18nRetire}
          close={() => setRetireId(null)}
          submit={handleRetire}
        />
      )}
    </Stack>
  );
}
