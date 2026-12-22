import { useId, useState } from "react";
import { Badge, IconButton, Popover, Tooltip } from "@mui/material";
import NotificationsOutlined from "@mui/icons-material/NotificationsOutlined";
import type { GetHomeApiResponse } from "@rd/api-client";
import { useReadNoticeIds, writeReadNoticeIds } from "@rd/platform";
import { Box, Button, Stack, Typography } from "@rd/ui";

export function Notifications({
  agentId,
  home,
  failed,
}: {
  agentId: string;
  home?: GetHomeApiResponse;
  failed: boolean;
}) {
  const read = useReadNoticeIds(agentId);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  const titleId = useId();
  const items = [
    ...(home?.notices ?? []).map((item) => ({ ...item, id: `notice:${item.id}`, type: "Notice" })),
    ...(home?.banners ?? []).map((item) => ({ ...item, id: `banner:${item.id}`, type: "Update" })),
  ];
  const unread = items.filter((item) => !read.has(item.id));

  function markAsRead() {
    if (!unread.length) return;
    writeReadNoticeIds(agentId, new Set([...read, ...unread.map((item) => item.id)]));
  }

  return (
    <>
      <Tooltip title="Notifications">
        <IconButton
          data-testid="shell-notifications-trigger"
          aria-label={`Notifications, ${unread.length} unread`}
          aria-haspopup="dialog"
          aria-expanded={Boolean(anchor)}
          aria-controls={anchor ? id : undefined}
          onClick={(event) => setAnchor(event.currentTarget)}
          color="inherit"
        >
          <Badge badgeContent={unread.length} color="primary" aria-hidden="true">
            <NotificationsOutlined fontSize="small" />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        data-portal-chrome
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        PaperProps={{
          id,
          role: "dialog",
          "aria-labelledby": titleId,
          sx: { width: 360, border: 1, borderColor: "divider", p: 2 },
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
          <Typography id={titleId} component="h2" variant="h6">
            Notifications
          </Typography>
          {items.length > 0 && (
            <Button
              data-testid="shell-notifications-mark-read"
              size="small"
              aria-disabled={!unread.length}
              onClick={markAsRead}
              sx={{ "&[aria-disabled=true]": { color: "text.secondary" } }}
            >
              Mark all as read
            </Button>
          )}
        </Stack>
        {items.length > 0 ? (
          <Box
            component="ul"
            data-testid="shell-notifications-list"
            sx={{ m: 0, p: 0, listStyle: "none" }}
          >
            {items.map((item) => (
              <Box
                component="li"
                key={item.id}
                data-testid={`shell-notification-${item.id}`}
                sx={{ py: 1.5, borderTop: 1, borderColor: "divider", overflowWrap: "anywhere" }}
              >
                <Typography variant="caption" color="text.secondary">
                  {item.type}
                  {read.has(item.id) ? "" : " · Unread"}
                </Typography>
                <Typography component="h3" variant="body2" fontWeight={700}>
                  {item.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {item.body}
                </Typography>
              </Box>
            ))}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {home
              ? "No notifications"
              : failed
                ? "Notifications unavailable"
                : "Loading notifications…"}
          </Typography>
        )}
      </Popover>
    </>
  );
}
