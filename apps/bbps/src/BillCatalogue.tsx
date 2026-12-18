import { useState } from "react";
import { useListBbpsBillersQuery, useListBbpsCategoriesQuery } from "@rd/api-client";
import { Box, Button, Chip, EmptyState, SearchSelect, Stack, Typography } from "@rd/ui";
import { CategoryIcon } from "./CategoryIcon";
import type { Biller, Category } from "./bbps";

function CatalogueRetry({ title, retry }: { title: string; retry: () => void }) {
  return (
    <EmptyState
      testId="bbps-catalogue-error"
      title={title}
      description="Could not load this list. Try again."
      action={
        <Button
          size="small"
          variant="outlined"
          onClick={retry}
          testId="bbps-catalogue-retry-button"
        >
          Retry
        </Button>
      }
    />
  );
}

export function Categories({
  active,
  select,
}: {
  active: boolean;
  select: (category: Category) => void;
}) {
  const query = useListBbpsCategoriesQuery(undefined, { skip: !active });
  if (query.isError)
    return <CatalogueRetry title="No categories to display" retry={() => void query.refetch()} />;
  if (!query.data)
    return (
      <Typography role="status" data-testid="bbps-categories-loading">
        Loading bill categories…
      </Typography>
    );
  if (!query.data.items.length)
    return (
      <EmptyState
        testId="bbps-categories-empty"
        title="No bill categories available"
        description="Refresh to check again."
        action={
          <Button
            size="small"
            variant="outlined"
            onClick={() => void query.refetch()}
            testId="bbps-categories-refresh-button"
          >
            Refresh
          </Button>
        }
      />
    );
  return (
    <Box
      data-testid="bbps-categories"
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))" },
        gap: 1.5,
        maxHeight: { md: 320 },
        overflowY: "auto",
        p: 0.5,
      }}
    >
      {query.data.items.map((category) => {
        return (
          <Button
            key={category.code}
            variant="outlined"
            onClick={() => select(category)}
            testId={`bbps-category-${category.code}`}
            sx={{ flexDirection: "column", gap: 1, minHeight: 96, overflowWrap: "anywhere" }}
          >
            <CategoryIcon code={category.code} />
            {category.name}
          </Button>
        );
      })}
    </Box>
  );
}

const amountRules: Record<Biller["amountRule"], string> = {
  exact: "Exact amount",
  partial: "Partial payment allowed",
  any: "Any amount",
};

export function BillerPicker({
  category,
  active,
  select,
}: {
  category: Category;
  active: boolean;
  select: (biller: Biller) => void;
}) {
  const [input, setInput] = useState("");
  const [searched, setSearched] = useState("");
  const minChars = 2;
  const term = input.trim();
  const useSearch = term.length >= minChars;
  const waiting = useSearch && term !== searched;
  const query = useListBbpsBillersQuery(
    { category: category.code, q: useSearch ? searched || undefined : undefined },
    { skip: !active || waiting },
  );
  const unavailable = !waiting && query.isError && !query.currentData;
  const popular = useSearch ? [] : (query.currentData?.items.slice(0, 3) ?? []);

  return (
    <Stack spacing={1.5} data-testid="bbps-biller-picker">
      <Stack direction="row" alignItems="center" gap={1}>
        <CategoryIcon code={category.code} />
        <Typography color="text.secondary">{category.name}</Typography>
      </Stack>
      <SearchSelect
        testId="bbps-biller-search"
        label="Search billers"
        value={null}
        onChange={(biller) => {
          if (biller) select(biller);
        }}
        options={query.currentData?.items ?? []}
        getOptionLabel={(biller) => biller.name}
        getOptionKey={(biller) => biller.id}
        renderOption={(biller) => ({
          primary: biller.name,
          secondary: `${biller.fetchRequired ? "Fetch bill" : "Quick pay"} · ${amountRules[biller.amountRule]}`,
          icon: <CategoryIcon code={category.code} />,
        })}
        onInputChange={setInput}
        onSearch={setSearched}
        minChars={minChars}
        showOptionsBelowMinChars
        loading={waiting || (query.isFetching && !query.currentData)}
        noOptionsText={unavailable ? "Billers unavailable" : "No billers found"}
        maxLength={80}
        disablePortal
      />
      {popular.length > 0 && (
        <Stack
          direction="row"
          alignItems="center"
          gap={1}
          data-testid="bbps-popular-billers"
          sx={{
            display: "none",
            "@media (min-width: 1024px) and (min-height: 850px)": { display: "flex" },
          }}
        >
          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
            Popular billers
          </Typography>
          {popular.map((biller) => (
            <Chip
              key={biller.id}
              data-testid={`bbps-popular-biller-${biller.id}`}
              label={biller.name}
              size="small"
              variant="outlined"
              onClick={() => select(biller)}
              sx={{ minWidth: 0, maxWidth: 180 }}
            />
          ))}
        </Stack>
      )}
      {unavailable && (
        <CatalogueRetry title="No billers to display" retry={() => void query.refetch()} />
      )}
    </Stack>
  );
}
