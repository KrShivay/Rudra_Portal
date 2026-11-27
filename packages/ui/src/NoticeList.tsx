import { Box, Stack, Typography } from "@mui/material";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";

const kinds = {
  info: { color: "info.main", Icon: InfoOutlined },
  warning: { color: "warning.main", Icon: WarningAmberOutlined },
  critical: { color: "error.main", Icon: ErrorOutline },
} as const;

export type NoticeItem = {
  id: string;
  title: string;
  body: string;
  severity: keyof typeof kinds;
  /** Accessible name of the severity icon. */
  label: string;
  unread: boolean;
  publishedAt?: string;
  /** Relative publication time such as "1 hour ago". */
  time?: string;
};

/** List notices with a severity icon, relative time and an unread dot. */
export function NoticeList({ items }: { items: readonly NoticeItem[] }) {
  return (
    <Stack
      component="ul"
      sx={{
        m: 0,
        p: 0,
        listStyle: "none",
        "& > li + li": { borderTop: 1, borderColor: "divider", pt: 1.25 },
      }}
      gap={1.25}
    >
      {items.map(({ id, title, body, severity, label, unread, publishedAt, time }) => {
        const { Icon, color } = kinds[severity];
        return (
          <Stack component="li" key={id} direction="row" gap={1}>
            <Icon titleAccess={label} fontSize="small" sx={{ color, mt: 0.25 }} />
            <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
              <Typography component="h3" variant="body2" fontWeight={700}>
                {title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {body}
              </Typography>
              {time && (
                <Typography
                  component="time"
                  dateTime={publishedAt}
                  variant="caption"
                  color="text.secondary"
                >
                  {time}
                </Typography>
              )}
            </Box>
            {unread && (
              <Box
                role="img"
                aria-label="Unread"
                sx={{
                  width: 8,
                  height: 8,
                  mt: 0.75,
                  borderRadius: "50%",
                  bgcolor: "primary.main",
                  flexShrink: 0,
                }}
              />
            )}
          </Stack>
        );
      })}
    </Stack>
  );
}
