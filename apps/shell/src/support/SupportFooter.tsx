import type { SxProps, Theme } from "@mui/material/styles";
import { Link as RouterLink } from "react-router-dom";
import { Box, Link, Stack } from "@rd/ui";
import { legalPages, supportPage } from "./links";

export function SupportFooter({
  signedIn = false,
  sx,
}: {
  signedIn?: boolean;
  sx?: SxProps<Theme>;
}) {
  const links = signedIn ? [supportPage, ...Object.values(legalPages)] : Object.values(legalPages);
  return (
    <Box
      component="footer"
      sx={[
        { pt: signedIn ? { xs: 2, lg: 1 } : 2, borderTop: 1, borderColor: "divider" },
        ...(sx ? (Array.isArray(sx) ? sx : [sx]) : []),
      ]}
    >
      <Stack component="nav" aria-label="Support and legal" direction="row" gap={2} flexWrap="wrap">
        {links.map(({ label, path }) => (
          <Link
            key={path}
            component={RouterLink}
            to={path}
            variant="body2"
            data-testid={`support-footer-${path.slice(1).replaceAll("/", "-")}`}
          >
            {label}
          </Link>
        ))}
      </Stack>
    </Box>
  );
}
