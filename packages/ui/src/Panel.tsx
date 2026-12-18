import { useId, type PropsWithChildren, type ReactNode } from "react";
import { Box, Card, Stack, Typography } from "@mui/material";

export type PanelProps = PropsWithChildren<{
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  dense?: boolean;
  testId?: string;
}>;

/** Group dashboard content under a named card with optional actions. */
export function Panel({ title, description, actions, dense, children, testId }: PanelProps) {
  const id = useId();
  const padding = dense ? 1.5 : 2;
  return (
    <Card component="section" data-testid={testId} aria-labelledby={id} sx={{ p: padding }}>
      <Stack direction="row" gap={1} justifyContent="space-between" flexWrap="wrap">
        <Box>
          <Typography id={id} component="h2" variant="h6">
            {title}
          </Typography>
          {description != null && (
            <Typography variant="caption" color="text.secondary" component="div">
              {description}
            </Typography>
          )}
        </Box>
        {actions}
      </Stack>
      <Box sx={{ mt: padding }}>{children}</Box>
    </Card>
  );
}
