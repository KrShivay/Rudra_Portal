import { useHistoryMessages } from "./i18n";
import { useId } from "react";
import { TextField } from "@mui/material";

export type SortDirection = "asc" | "desc";

export function SortSelect<Field extends string>({
  options,
  sort,
  direction,
  onSort,
}: {
  options: readonly { field: Field; ascending: string; descending: string }[];
  sort: Field;
  direction: SortDirection;
  onSort: (field: Field, direction: SortDirection) => void;
}) {
  const msg = useHistoryMessages();
  const id = useId();
  return (
    <TextField
      id={id}
      select
      SelectProps={{ native: true }}
      label={msg.sort}
      size="small"
      value={`${sort}/${direction}`}
      onChange={(event) => {
        for (const { field } of options) {
          if (event.target.value === `${field}/asc`) onSort(field, "asc");
          if (event.target.value === `${field}/desc`) onSort(field, "desc");
        }
      }}
    >
      {options.flatMap(({ field, ascending, descending }) => [
        <option key={`${field}/desc`} value={`${field}/desc`}>
          {descending}
        </option>,
        <option key={`${field}/asc`} value={`${field}/asc`}>
          {ascending}
        </option>,
      ])}
    </TextField>
  );
}
