/** Shared layout for ordinary form fields; filters and digit inputs keep their own sizing. */
export const formColumnSx = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  width: "100%",
  maxWidth: 560,
  minWidth: 0,
  alignItems: "start",
  gap: 2,
  "& .MuiFormHelperText-root": { overflowWrap: "anywhere" },
} as const;
