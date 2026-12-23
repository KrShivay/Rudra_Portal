import { useMemo, useState } from "react";
import {
  CONFIG_STEP_IDS,
  CORE_REQUIRED_FIELD_KEYS,
  DATE_FIELD_KEYS,
  ENTRY_STEP_IDS,
  ONBOARDING_FIELD_KEYS,
  ONBOARDING_UPLOAD_DOCUMENT_TYPES,
  SELECT_FIELD_KEYS,
  TAIL_STEP_IDS,
  TOGGLEABLE_STEP_IDS,
  onboardingConfigSchema,
  type ConfigStepId,
  type OnboardingConfig,
  type OnboardingFieldConfig,
  type OnboardingFieldKey,
  type OnboardingUploadDocumentType,
} from "@rd/server-kit/onboarding-config";
import { Checkbox, FormControlLabel, Tab, Tabs, TextField } from "@mui/material";
import { Alert, Box, Button, Panel, Stack, Typography, useToast } from "@rd/ui";
import { useSubmission } from "../forms";

type Step = OnboardingConfig["steps"][number];
const agentTypes = ["agent", "distributor"] as const;
const toggleable = new Set<ConfigStepId>(TOGGLEABLE_STEP_IDS);
const entry = new Set<ConfigStepId>(ENTRY_STEP_IDS);
const tail = new Set<ConfigStepId>(TAIL_STEP_IDS);
const sections = [...new Set(ONBOARDING_FIELD_KEYS.map((key) => key.split(".")[0]!))];
const grid = {
  display: "grid",
  gap: 2,
  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
};

function label(value: string) {
  const words = value.replaceAll("_", " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function format(config: OnboardingConfig) {
  return JSON.stringify(config, null, 2);
}

function validate(text: string) {
  try {
    const result = onboardingConfigSchema.safeParse(JSON.parse(text));
    if (result.success) return { config: result.data, errors: [] };
    return {
      errors: result.error.issues.map(({ path, message }) =>
        path.length ? `${path.map(String).join(" / ")} — ${message}` : message,
      ),
    };
  } catch {
    return { errors: ["Invalid JSON."] };
  }
}

type DiffChange = { path: string; before?: unknown; after?: unknown };

export function OnboardingEditor({
  initial,
  save,
  convert,
  close,
}: {
  initial: OnboardingConfig;
  save?: (body: OnboardingConfig) => Promise<void>;
  convert?: () => Promise<{ body: OnboardingConfig; changes: DiffChange[] }>;
  close: () => void;
}) {
  const [tab, setTab] = useState(save ? "structured" : "json");
  const [baseline, setBaseline] = useState(() => format(initial));
  const [model, setModel] = useState(initial);
  const [raw, setRaw] = useState(baseline);
  const [rawEdited, setRawEdited] = useState(false);
  const [convertDiff, setConvertDiff] = useState<DiffChange[] | null>(null);
  const validation = useMemo(() => validate(raw), [raw]);
  const submission = useSubmission();
  const toast = useToast();
  const dirty = raw !== baseline;

  function edit(config: OnboardingConfig) {
    setModel(config);
    setRaw(format(config));
  }

  function selectTab(next: string) {
    if (next === "structured" && rawEdited) {
      if (!validation.config) return;
      setModel(validation.config);
      setRawEdited(false);
    }
    setTab(next);
  }

  function submit() {
    const body = validation.config;
    if (!save || !body) return;
    void submission.run(async () => {
      await save(body);
      edit(body);
      setRawEdited(false);
      setBaseline(format(body));
      toast.notify({ severity: "success", message: "Draft saved." });
    });
  }

  function handleConvert() {
    if (!convert) return;
    void submission.run(async () => {
      const result = await convert();
      edit(result.body);
      setRawEdited(false);
      setBaseline(format(result.body));
      setConvertDiff(result.changes);
      toast.notify({ severity: "success", message: "Converted to new format (schemaVersion 2)." });
    });
  }

  return (
    <Stack spacing={2} data-testid="admin-onboarding-editor">
      <Tabs
        value={tab}
        onChange={(_event, next: string) => selectTab(next)}
        aria-label="Configuration editor"
        variant="scrollable"
      >
        {save && (
          <Tab
            id="config-structured"
            data-testid="admin-onboarding-tab-structured"
            aria-controls="config-panel"
            label="Structured"
            value="structured"
            disabled={submission.busy || (rawEdited && !validation.config)}
          />
        )}
        <Tab
          id="config-json"
          data-testid="admin-onboarding-tab-json"
          aria-controls="config-panel"
          label="JSON"
          value="json"
          disabled={submission.busy}
        />
        <Tab
          id="config-preview"
          data-testid="admin-onboarding-tab-preview"
          aria-controls="config-panel"
          label="Preview"
          value="preview"
          disabled={submission.busy}
        />
      </Tabs>
      <Stack spacing={2} id="config-panel" role="tabpanel" aria-labelledby={`config-${tab}`}>
        {tab === "structured" && (
          <Box
            component="fieldset"
            disabled={submission.busy}
            sx={{ display: "grid", gap: 2, border: 0, p: 0, m: 0, minWidth: 0 }}
          >
            <FieldEditor fields={model.fields} change={(fields) => edit({ ...model, fields })} />
            <StepEditor steps={model.steps} change={(steps) => edit({ ...model, steps })} />
            <DocumentsEditor
              documents={model.documents}
              change={(documents) => edit({ ...model, documents })}
            />
            <DeepLinkEditor
              links={model.deepLinks}
              change={(deepLinks) => edit({ ...model, deepLinks })}
            />
          </Box>
        )}
        {tab === "json" && (
          <TextField
            data-testid="admin-onboarding-json-field"
            label="Configuration JSON"
            multiline
            minRows={12}
            maxRows={26}
            fullWidth
            value={raw}
            inputProps={{
              readOnly: !save,
              spellCheck: false,
              style: { fontFamily: "monospace" },
              "data-testid": "admin-onboarding-json-input",
            }}
            disabled={submission.busy}
            onChange={(event) => {
              setRaw(event.target.value);
              setRawEdited(true);
            }}
          />
        )}
        {tab === "preview" && validation.config && <StepPreview config={validation.config} />}
        {validation.errors.length > 0 && (
          <Alert severity="error" data-testid="admin-onboarding-json-error">
            <ul style={{ margin: 0, paddingInlineStart: 20 }}>
              {validation.errors.map((error, index) => (
                <li key={index}>{error}</li>
              ))}
            </ul>
          </Alert>
        )}
      </Stack>
      {submission.error && (
        <Alert severity="error" data-testid="admin-onboarding-save-error">
          {submission.error.text}
        </Alert>
      )}
      {convertDiff && (
        <Alert severity="info" data-testid="admin-onboarding-convert-diff">
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            Converted to schemaVersion 2 ({convertDiff.length} changes)
          </Typography>
          <ul style={{ margin: 0, paddingInlineStart: 20 }}>
            {convertDiff.slice(0, 20).map((change) => (
              <li key={change.path}>
                <code>{change.path}</code>
              </li>
            ))}
          </ul>
        </Alert>
      )}
      <Stack
        direction="row"
        spacing={1}
        sx={{
          position: "sticky",
          bottom: 0,
          zIndex: 1,
          py: 1,
          bgcolor: "background.paper",
          borderTop: 1,
          borderColor: "divider",
        }}
      >
        <Button testId="admin-onboarding-back" onClick={close} disabled={submission.busy}>
          {dirty ? "Discard changes" : "Back to versions"}
        </Button>
        {save && (
          <Button
            testId="admin-onboarding-save-draft"
            variant="contained"
            disabled={!validation.config || !dirty || submission.busy}
            onClick={submit}
          >
            Save draft
          </Button>
        )}
        {convert && model.schemaVersion !== 2 && (
          <Button
            testId="admin-onboarding-convert"
            variant="outlined"
            disabled={submission.busy || dirty}
            onClick={handleConvert}
          >
            Convert to new format
          </Button>
        )}
      </Stack>
    </Stack>
  );
}

function StepEditor({ steps, change }: { steps: Step[]; change: (steps: Step[]) => void }) {
  function move(index: number, offset: number) {
    const updated = [...steps];
    const [step] = updated.splice(index, 1);
    updated.splice(index + offset, 0, step!);
    change(updated);
  }
  return (
    <Panel title="Steps">
      <Stack spacing={1}>
        {steps.map((step, index) => {
          const locked = !toggleable.has(step.id);
          const reason = entry.has(step.id)
            ? "Fixed entry step"
            : tail.has(step.id)
              ? "Fixed final step"
              : "Required by Core";
          const reorderable = !entry.has(step.id) && !tail.has(step.id);
          const name = label(step.id);
          const update = (patch: Partial<Step>) =>
            change(steps.map((item) => (item.id === step.id ? { ...item, ...patch } : item)));
          return (
            <Stack
              key={step.id}
              direction={{ xs: "column", sm: "row" }}
              alignItems={{ sm: "center" }}
              spacing={1}
              sx={{ py: 1, borderBottom: "1px solid var(--rd-fx-border)" }}
            >
              <Box sx={{ flex: 1 }}>
                <FormControlLabel
                  label={name}
                  control={
                    <Checkbox
                      data-testid={`admin-onboarding-step-enabled-${step.id}`}
                      disabled={locked}
                      checked={step.enabled}
                      inputProps={
                        {
                          "data-testid": `admin-onboarding-step-${step.id}`,
                        } as React.InputHTMLAttributes<HTMLInputElement>
                      }
                      onChange={(_, enabled) => update({ enabled })}
                    />
                  }
                />
                {locked && (
                  <Typography variant="caption" color="text.secondary">
                    {reason}
                  </Typography>
                )}
              </Box>
              {!locked && (
                <TextField
                  data-testid={`admin-onboarding-step-agent-type-${step.id}`}
                  select
                  SelectProps={{ native: true }}
                  size="small"
                  label={`${name} runs for`}
                  value={step.when?.agentType.length === 1 ? step.when.agentType[0] : "all"}
                  onChange={(event) => {
                    const type = agentTypes.find((value) => value === event.target.value);
                    update({ when: type ? { agentType: [type] } : undefined });
                  }}
                  sx={{ minWidth: 170 }}
                >
                  <option value="all">Everyone</option>
                  <option value="agent">Agents</option>
                  <option value="distributor">Distributors</option>
                </TextField>
              )}
              {reorderable && (
                <Stack direction="row">
                  <Button
                    data-testid={`admin-onboarding-step-up-${step.id}`}
                    aria-label={`Move ${name} up`}
                    disabled={index <= ENTRY_STEP_IDS.length}
                    onClick={() => move(index, -1)}
                  >
                    Up
                  </Button>
                  <Button
                    data-testid={`admin-onboarding-step-down-${step.id}`}
                    aria-label={`Move ${name} down`}
                    disabled={index >= steps.length - TAIL_STEP_IDS.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    Down
                  </Button>
                </Stack>
              )}
            </Stack>
          );
        })}
      </Stack>
    </Panel>
  );
}

function FieldEditor({
  fields,
  change,
}: {
  fields: OnboardingConfig["fields"];
  change: (value: OnboardingConfig["fields"]) => void;
}) {
  const [key, setKey] = useState<OnboardingFieldKey>("personal.name");
  const section = key.split(".")[0]!;
  const input = fields[key];
  const locked = CORE_REQUIRED_FIELD_KEYS.has(key);
  const update = (patch: Partial<OnboardingFieldConfig>) =>
    change({ ...fields, [key]: { ...input, ...patch } });
  const numeric = (
    property: "minLength" | "maxLength" | "minAgeYears" | "maxAgeYears",
    name: string,
  ) => (
    <TextField
      data-testid={`admin-onboarding-field-limit-${property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
      type="number"
      label={name}
      value={input[property] ?? ""}
      onChange={(event) => {
        const value = event.target.value;
        update({ [property]: value === "" ? undefined : Number(value) });
      }}
    />
  );
  return (
    <Panel title="Fields">
      <Stack spacing={2}>
        <Box sx={grid}>
          <TextField
            data-testid="admin-onboarding-section-field"
            select
            SelectProps={{ native: true }}
            label="Section"
            value={section}
            inputProps={{ "data-testid": "admin-onboarding-field-section" }}
            onChange={(event) => {
              const first = ONBOARDING_FIELD_KEYS.find((name) =>
                name.startsWith(event.target.value + "."),
              );
              if (first) setKey(first);
            }}
          >
            {sections.map((name) => (
              <option key={name} value={name}>
                {label(name)}
              </option>
            ))}
          </TextField>
          <TextField
            data-testid="admin-onboarding-selector-field"
            select
            SelectProps={{ native: true }}
            label="Field"
            value={key}
            inputProps={{ "data-testid": "admin-onboarding-field-select" }}
            onChange={(event) => setKey(event.target.value as OnboardingFieldKey)}
          >
            {ONBOARDING_FIELD_KEYS.filter((name) => name.startsWith(section + ".")).map((name) => (
              <option key={name} value={name}>
                {label(name.split(".")[1]!)}
              </option>
            ))}
          </TextField>
        </Box>
        <Stack direction="row" alignItems="center" flexWrap="wrap">
          <FormControlLabel
            label="Visible"
            control={
              <Checkbox
                data-testid="admin-onboarding-field-visible"
                checked={input.visible}
                disabled={locked}
                onChange={(_, visible) => update({ visible, required: visible && input.required })}
              />
            }
          />
          <FormControlLabel
            label="Required"
            control={
              <Checkbox
                data-testid="admin-onboarding-field-required"
                checked={input.required}
                disabled={locked || !input.visible}
                onChange={(_, required) => update({ required })}
              />
            }
          />
          {locked && (
            <Typography variant="body2" color="text.secondary">
              Required by Core
            </Typography>
          )}
        </Stack>
        <Box sx={grid}>
          <TextField
            data-testid="admin-onboarding-field-label-en-field"
            label="Label (EN)"
            value={input.label.en}
            inputProps={{ "data-testid": "admin-onboarding-field-label-en" }}
            onChange={(event) => update({ label: { ...input.label, en: event.target.value } })}
          />
          <TextField
            data-testid="admin-onboarding-field-label-hi-field"
            label="Label (HI)"
            value={input.label.hi}
            inputProps={{ "data-testid": "admin-onboarding-field-label-hi" }}
            onChange={(event) => update({ label: { ...input.label, hi: event.target.value } })}
          />
          {numeric("minLength", "Min length")}
          {numeric("maxLength", "Max length")}
          {DATE_FIELD_KEYS.has(key) && numeric("minAgeYears", "Min age (years)")}
          {DATE_FIELD_KEYS.has(key) && numeric("maxAgeYears", "Max age (years)")}
          <TextField
            data-testid="admin-onboarding-field-pattern"
            label="Pattern"
            value={input.pattern ?? ""}
            onChange={(event) => update({ pattern: event.target.value || undefined })}
          />
        </Box>
        {SELECT_FIELD_KEYS.has(key) && <OptionsEditor field={input} change={update} />}
      </Stack>
    </Panel>
  );
}

function OptionsEditor({
  field,
  change,
}: {
  field: OnboardingFieldConfig;
  change: (patch: Partial<OnboardingFieldConfig>) => void;
}) {
  const options = field.options ?? [];
  function update(index: number, option: (typeof options)[number]) {
    change({ options: options.map((value, i) => (i === index ? option : value)) });
  }
  return (
    <Stack spacing={2}>
      <Typography component="h3" variant="h3">
        Options
      </Typography>
      <FormControlLabel
        label="Allow Other"
        control={
          <Checkbox
            data-testid="admin-onboarding-allow-other"
            checked={Boolean(field.allowOther)}
            onChange={(_, allowOther) =>
              change({ allowOther, otherMaxLength: allowOther ? field.otherMaxLength : undefined })
            }
          />
        }
      />
      {options.map((option, index) => (
        <Box key={index} sx={grid}>
          <TextField
            data-testid={`admin-onboarding-option-field-code-${index}`}
            label={`Option ${index + 1} code`}
            value={option.code}
            inputProps={{ "data-testid": `admin-onboarding-option-code-${index}` }}
            onChange={(event) => update(index, { ...option, code: event.target.value })}
          />
          <TextField
            data-testid={`admin-onboarding-option-en-field-${index}`}
            label={`Option ${index + 1} label (EN)`}
            value={option.label.en}
            inputProps={{ "data-testid": `admin-onboarding-option-en-${index}` }}
            onChange={(event) =>
              update(index, { ...option, label: { ...option.label, en: event.target.value } })
            }
          />
          <TextField
            data-testid={`admin-onboarding-option-hi-field-${index}`}
            label={`Option ${index + 1} label (HI)`}
            value={option.label.hi}
            inputProps={{ "data-testid": `admin-onboarding-option-hi-${index}` }}
            onChange={(event) =>
              update(index, { ...option, label: { ...option.label, hi: event.target.value } })
            }
          />
          <Button
            testId={`admin-onboarding-option-remove-${index}`}
            aria-label={`Remove option ${index + 1}`}
            onClick={() => {
              const remaining = options.filter((_, i) => i !== index);
              change({ options: remaining.length ? remaining : undefined });
            }}
          >
            Remove
          </Button>
        </Box>
      ))}
      <Button
        testId="admin-onboarding-add-option"
        sx={{ alignSelf: "start" }}
        disabled={options.length >= 100}
        onClick={() => change({ options: [...options, { code: "", label: { en: "", hi: "" } }] })}
      >
        Add option
      </Button>
    </Stack>
  );
}

const DOCUMENT_TYPE_LABELS: Record<OnboardingUploadDocumentType, string> = {
  pan_card: "PAN card",
  aadhaar_front: "Aadhaar front",
  aadhaar_back: "Aadhaar back",
  aadhaar_photo: "Aadhaar photo",
  business_proof: "Business proof",
  business_goods_photo: "Business goods photo",
  shop_photo: "Shop photo",
  selfie_with_store: "Selfie with store",
  employee_photo_with_owner: "Employee photo with owner",
  bank_proof: "Bank proof",
};

function DocumentsEditor({
  documents,
  change,
}: {
  documents: OnboardingConfig["documents"];
  change: (documents: OnboardingConfig["documents"]) => void;
}) {
  function toggle(
    agentType: (typeof agentTypes)[number],
    docType: OnboardingUploadDocumentType,
    checked: boolean,
  ) {
    const current = new Set(documents.requiredByAgentType[agentType]);
    if (checked) current.add(docType);
    else current.delete(docType);
    const next = ONBOARDING_UPLOAD_DOCUMENT_TYPES.filter((item) => current.has(item));
    change({
      ...documents,
      requiredByAgentType: {
        ...documents.requiredByAgentType,
        [agentType]: next,
      },
    });
  }

  return (
    <Panel title="Required documents">
      <Box sx={grid}>
        {agentTypes.map((type) => {
          const selected = new Set(documents.requiredByAgentType[type]);
          return (
            <Box key={type} role="group" aria-label={`Required documents for ${label(type)}`}>
              <Typography component="h3" variant="h3" sx={{ mb: 1 }}>
                {label(type)}
              </Typography>
              <Stack spacing={0.5}>
                {ONBOARDING_UPLOAD_DOCUMENT_TYPES.map((docType) => (
                  <FormControlLabel
                    key={docType}
                    label={DOCUMENT_TYPE_LABELS[docType]}
                    control={
                      <Checkbox
                        data-testid={`admin-onboarding-document-required-${type}-${docType.replaceAll("_", "-")}`}
                        checked={selected.has(docType)}
                        onChange={(_, checked) => toggle(type, docType, checked)}
                      />
                    }
                  />
                ))}
              </Stack>
            </Box>
          );
        })}
      </Box>
    </Panel>
  );
}

function DeepLinkEditor({
  links,
  change,
}: {
  links: OnboardingConfig["deepLinks"];
  change: (links: OnboardingConfig["deepLinks"]) => void;
}) {
  const [slug, setSlug] = useState("");
  const possibleTargets = CONFIG_STEP_IDS.filter((id) => !entry.has(id) && id !== "submitted");
  return (
    <Panel title="Deep links">
      <Stack spacing={2}>
        {Object.entries(links).map(([name, target]) => (
          <Box key={name} sx={grid}>
            <TextField
              data-testid="admin-onboarding-deep-link-step"
              select
              SelectProps={{ native: true }}
              label={`Step for ${name}`}
              value={target}
              onChange={(event) => change({ ...links, [name]: event.target.value as ConfigStepId })}
            >
              {possibleTargets.map((id) => (
                <option key={id} value={id}>
                  {label(id)}
                </option>
              ))}
            </TextField>
            <Button
              data-testid="admin-onboarding-deep-link-remove"
              aria-label={`Remove deep link ${name}`}
              onClick={() => {
                change(Object.fromEntries(Object.entries(links).filter(([key]) => key !== name)));
              }}
            >
              Remove
            </Button>
          </Box>
        ))}
        <Box sx={grid}>
          <TextField
            data-testid="admin-onboarding-deep-link-slug"
            label="New deep link slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
          />
          <Button
            data-testid="admin-onboarding-deep-link-add"
            disabled={
              slug.length > 64 ||
              !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
              Object.hasOwn(links, slug)
            }
            onClick={() => {
              change({ ...links, [slug]: "review" });
              setSlug("");
            }}
          >
            Add deep link
          </Button>
        </Box>
      </Stack>
    </Panel>
  );
}

function StepPreview({ config }: { config: OnboardingConfig }) {
  return (
    <Box sx={grid}>
      {agentTypes.map((type) => (
        <Panel key={type} title={label(type)}>
          <Box component="ol" sx={{ my: 0, pl: 3 }}>
            {config.steps
              .filter((step) => step.enabled && (!step.when || step.when.agentType.includes(type)))
              .map((step) => (
                <li key={step.id}>{label(step.id)}</li>
              ))}
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
            Required documents:{" "}
            {config.documents.requiredByAgentType[type]
              .map((docType) => DOCUMENT_TYPE_LABELS[docType])
              .join(", ")}
          </Typography>
        </Panel>
      ))}
    </Box>
  );
}
