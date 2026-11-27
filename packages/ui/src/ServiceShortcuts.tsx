import { Box, Button, Typography } from "@mui/material";
import GridViewOutlined from "@mui/icons-material/GridViewOutlined";
import { ServiceIcon } from "./ServiceIcon";

const mobile = "@media (max-width: 599.95px)";
const iconTile = {
  display: "grid",
  placeItems: "center",
  flexShrink: 0,
  width: 40,
  height: 40,
  borderRadius: "var(--rd-fx-radius-tile)",
  bgcolor: "var(--rd-fx-brand-soft)",
  color: "var(--rd-fx-brand-text)",
  [mobile]: { width: 52, height: 52, borderRadius: "16px" },
};

export type ServiceShortcut = {
  id: string;
  label: string;
  hint: string;
  icon: Parameters<typeof ServiceIcon>[0]["name"];
  disabled: boolean;
  shortcut?: string;
  onClick: () => void;
};

/** Service shortcut grid: cards on desktop, a four-column icon grid below 600 px. */
export function ServiceShortcuts({
  items,
  idPrefix,
  onAll,
}: {
  items: readonly ServiceShortcut[];
  idPrefix: string;
  onAll: () => void;
}) {
  return (
    <Box
      sx={{
        display: "grid",
        gap: "12px",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
        [mobile]: { gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "12px 4px" },
      }}
    >
      {items.map(({ id, label, hint, icon, disabled, shortcut, onClick }) => {
        const hintId = `${idPrefix}-${id}`;
        return (
          <Button
            key={id}
            variant="outlined"
            color="inherit"
            disabled={disabled}
            aria-label={label}
            aria-describedby={hintId}
            aria-keyshortcuts={shortcut}
            onClick={onClick}
            sx={{
              minWidth: 0,
              justifyContent: "flex-start",
              gap: 1.25,
              p: 1.25,
              textAlign: "start",
              lineHeight: 1.25,
              borderColor: "divider",
              borderRadius: "var(--rd-fx-radius-tile)",
              bgcolor: "var(--rd-fx-surface-raised)",
              overflowWrap: "anywhere",
              "&.Mui-disabled": {
                color: "text.secondary",
                borderColor: "divider",
                "& [data-service-icon]": { color: "inherit", bgcolor: "var(--rd-fx-track)" },
              },
              [mobile]: {
                p: 0,
                flexDirection: "column",
                gap: 0.5,
                border: 0,
                bgcolor: "transparent",
                textAlign: "center",
                fontSize: 12,
                alignSelf: "start",
              },
            }}
          >
            <Box component="span" data-service-icon sx={iconTile}>
              <ServiceIcon name={icon} />
            </Box>
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              {label}
              <Typography
                id={hintId}
                component="span"
                variant="caption"
                color="text.secondary"
                display="block"
                sx={disabled ? undefined : { [mobile]: { display: "none" } }}
              >
                {hint}
              </Typography>
            </Box>
            {shortcut && (
              <Box
                component="kbd"
                aria-hidden="true"
                sx={{
                  px: 0.5,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: "4px",
                  [mobile]: { display: "none" },
                }}
              >
                {shortcut}
              </Box>
            )}
          </Button>
        );
      })}
      <Button
        onClick={onAll}
        aria-label="All services"
        sx={{
          display: "none",
          [mobile]: { display: "flex", flexDirection: "column", gap: 0.5, p: 0, minWidth: 0 },
        }}
      >
        <Box component="span" sx={iconTile}>
          <GridViewOutlined />
        </Box>
        All
      </Button>
    </Box>
  );
}
