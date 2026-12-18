import { useHistoryMessages } from "./i18n";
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
  const msg = useHistoryMessages();
  return (
    <Button
      variant="outlined"
      startIcon={<FilterList />}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onToggle}
    >
      {msg.filter}
    </Button>
  );
}
