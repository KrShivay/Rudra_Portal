import { Link as RouterLink } from "react-router-dom";
import { Box, Link, Stack } from "@rd/ui";
import { legalPages, supportPage } from "./links";

export function SupportFooter({ signedIn = false }: { signedIn?: boolean }) {
  const links = signedIn ? [supportPage, ...Object.values(legalPages)] : Object.values(legalPages);
  return (
    <Box
      component="footer"
      sx={{ pt: signedIn ? { xs: 2, lg: 1 } : 2, borderTop: 1, borderColor: "divider" }}
    >
      <Stack component="nav" aria-label="Support and legal" direction="row" gap={2} flexWrap="wrap">
        {links.map(({ label, path }) => (
          <Link key={path} component={RouterLink} to={path} variant="body2">
            {label}
          </Link>
        ))}
      </Stack>
    </Box>
  );
}
