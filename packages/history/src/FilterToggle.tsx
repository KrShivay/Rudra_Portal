import { Button } from "@mui/material";
import FilterList from "@mui/icons-material/FilterList";

export function FilterToggle({
  expanded,
  controls,
  onToggle,
}: {
  expanded: boolean;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <Button
      variant="outlined"
      startIcon={<FilterList />}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onToggle}
    >
      Filter
    </Button>
  );
}
