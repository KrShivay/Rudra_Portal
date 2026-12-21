import { useId } from "react";
import { Box, Button, IconButton, Typography } from "@mui/material";
import GridViewOutlined from "@mui/icons-material/GridViewOutlined";
import StarBorderOutlined from "@mui/icons-material/StarBorderOutlined";
import StarOutlined from "@mui/icons-material/StarOutlined";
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
  /** Show the hint as a tag chip (for example "Not enabled"). */
  tag?: boolean;
  icon: Parameters<typeof ServiceIcon>[0]["name"];
  disabled: boolean;
  shortcut?: string;
  favourite?: boolean;
  onToggleFavourite?: () => void;
  onClick: () => void;
};

export type ServiceShortcutSection = {
  label?: string;
  items: readonly ServiceShortcut[];
};

const gridSx = {
  display: "grid",
  gap: "12px",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
  [mobile]: { gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "12px 4px" },
} as const;

/** Service shortcut grid: cards on desktop, a four-column icon grid below 600 px. */
export function ServiceShortcuts({
  items,
  sections,
  idPrefix,
  onAll,
  testId,
}: {
  items?: readonly ServiceShortcut[];
  sections?: readonly ServiceShortcutSection[];
  idPrefix: string;
  onAll: () => void;
  testId?: string;
}) {
  const groupPrefix = useId();
  const visibleSections = (sections ?? (items ? [{ items }] : [])).filter(
    (section) => section.items.length > 0,
  );

  return (
    <>
      {visibleSections.map((section, sectionIndex) => {
        const isLast = sectionIndex === visibleSections.length - 1;
        const groupId = `${groupPrefix}-${sectionIndex}`;
        return (
          <Box
            key={sectionIndex}
            role={section.label ? "group" : undefined}
            aria-labelledby={section.label ? groupId : undefined}
            sx={{ "& + &": { mt: 2 } }}
          >
            {section.label && (
              <Typography
                key="heading"
                id={groupId}
                component="h3"
                variant="caption"
                color="text.secondary"
                fontWeight={600}
                sx={{ mb: 1 }}
              >
                {section.label}
              </Typography>
            )}
            <Box key="grid" sx={gridSx}>
              {section.items.map(
                ({
                  id,
                  label,
                  hint,
                  tag,
                  icon,
                  disabled,
                  shortcut,
                  favourite,
                  onToggleFavourite,
                  onClick,
                }) => {
                  const hintId = `${idPrefix}-${id}`;
                  return (
                    <Box
                      key={id}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        minWidth: 0,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: "var(--rd-fx-radius-tile)",
                        bgcolor: "var(--rd-fx-surface-raised)",
                        "&:hover": { borderColor: "var(--rd-fx-border-strong)" },
                        ...(disabled && {
                          color: "text.secondary",
                          "& [data-service-icon]": {
                            color: "inherit",
                            bgcolor: "var(--rd-fx-track)",
                          },
                        }),
                        [mobile]: {
                          position: "relative",
                          flexDirection: "column",
                          border: 0,
                          bgcolor: "transparent",
                          alignSelf: "start",
                        },
                      }}
                    >
                      <Button
                        variant="text"
                        color="inherit"
                        disabled={disabled}
                        aria-describedby={hintId}
                        aria-keyshortcuts={shortcut}
                        data-testid={testId && `${testId}-${id}`}
                        onClick={onClick}
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          justifyContent: "flex-start",
                          gap: 1.25,
                          p: 1.25,
                          pr: onToggleFavourite ? 0.5 : 1.25,
                          textAlign: "start",
                          lineHeight: 1.25,
                          borderRadius: "var(--rd-fx-radius-tile)",
                          overflowWrap: "anywhere",
                          "&.Mui-disabled": { color: "text.secondary" },
                          [mobile]: {
                            width: "100%",
                            p: 0,
                            flexDirection: "column",
                            gap: 0.5,
                            textAlign: "center",
                            fontSize: "var(--rd-fx-type-caption)",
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
                            data-testid={tag ? `service-shortcut-tag-${id}` : undefined}
                            sx={
                              tag
                                ? {
                                    width: "fit-content",
                                    mt: 0.25,
                                    px: 0.75,
                                    border: 1,
                                    borderColor: "divider",
                                    borderRadius: 999,
                                  }
                                : disabled
                                  ? undefined
                                  : { [mobile]: { display: "none" } }
                            }
                          >
                            {hint}
                          </Typography>
                        </Box>
                        {shortcut && (
                          <Box
                            component="kbd"
                            aria-hidden="true"
                            sx={{ [mobile]: { display: "none" } }}
                          >
                            {shortcut}
                          </Box>
                        )}
                      </Button>
                      {onToggleFavourite && (
                        <IconButton
                          size="small"
                          aria-label={favourite ? "Remove from favourites" : "Add to favourites"}
                          aria-pressed={Boolean(favourite)}
                          data-testid={testId && `${testId}-favourite-${id}`}
                          onClick={onToggleFavourite}
                          sx={{
                            mr: 0.75,
                            flexShrink: 0,
                            color: favourite
                              ? "var(--rd-fx-brand-text)"
                              : "var(--rd-fx-text-tertiary)",
                            "&:hover": { color: "var(--rd-fx-brand-text)" },
                            [mobile]: { position: "absolute", top: -4, right: -4, mr: 0 },
                          }}
                        >
                          {favourite ? (
                            <StarOutlined fontSize="small" />
                          ) : (
                            <StarBorderOutlined fontSize="small" />
                          )}
                        </IconButton>
                      )}
                    </Box>
                  );
                },
              )}
              {isLast && (
                <Button
                  data-testid={testId && `${testId}-all`}
                  onClick={onAll}
                  aria-label="All services"
                  sx={{
                    display: "none",
                    [mobile]: {
                      display: "flex",
                      flexDirection: "column",
                      gap: 0.5,
                      p: 0,
                      minWidth: 0,
                    },
                  }}
                >
                  <Box component="span" sx={iconTile}>
                    <GridViewOutlined />
                  </Box>
                  All
                </Button>
              )}
            </Box>
          </Box>
        );
      })}
    </>
  );
}
