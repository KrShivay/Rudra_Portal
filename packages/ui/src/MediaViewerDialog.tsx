import { useId, useState, type ReactNode } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { Dialog } from "./Dialog";
import Close from "@mui/icons-material/Close";
import ZoomIn from "@mui/icons-material/ZoomIn";
import ZoomOut from "@mui/icons-material/ZoomOut";
import RotateRight from "@mui/icons-material/RotateRight";
import { pdfPreviewUrl } from "./pdf-preview";

export function ImageThumbnailButton({
  title,
  children,
  onClick,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <ButtonBase
      aria-label={`Open ${title} in viewer`}
      onClick={onClick}
      sx={{
        cursor: "zoom-in",
        display: "block",
        maxWidth: "100%",
        alignSelf: "start",
        "&:focus-visible": { outline: "3px solid var(--rd-fx-primary)", outlineOffset: 2 },
      }}
    >
      {children}
    </ButtonBase>
  );
}

export function MediaViewerDialog({
  open,
  title,
  kind,
  src,
  loading,
  error,
  onClose,
  actions,
  imageRegionLabel = "Image",
  onImageError,
}: {
  open: boolean;
  title: string;
  kind: "image" | "pdf";
  src?: string;
  loading?: boolean;
  error?: string;
  onClose: () => void;
  actions?: ReactNode;
  imageRegionLabel?: string;
  onImageError?: () => void;
}) {
  const id = useId();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [scale, setScale] = useState(1);
  const [actual, setActual] = useState(false);
  const [rotation, setRotation] = useState(0);
  const reset = () => {
    setScale(1);
    setActual(false);
    setRotation(0);
  };
  const close = () => {
    reset();
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      aria-labelledby={id}
      fullWidth
      maxWidth="xl"
      fullScreen={fullScreen}
      PaperProps={{
        sx: {
          height: fullScreen ? "100%" : "calc(100dvh - 48px)",
          maxHeight: fullScreen ? "none" : "calc(100dvh - 48px)",
        },
      }}
    >
      <DialogTitle id={id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {title}
        <Box sx={{ flex: 1 }} />
        {actions}
        <Tooltip title="Close">
          <IconButton aria-label="Close" onClick={close}>
            <Close />
          </IconButton>
        </Tooltip>
      </DialogTitle>
      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", minHeight: 0, p: 1 }}>
        {error ? (
          <Alert severity="error">{error}</Alert>
        ) : loading || !src ? (
          <Skeleton variant="rectangular" height="100%" />
        ) : kind === "pdf" ? (
          <Box
            component="iframe"
            src={pdfPreviewUrl(src)}
            title={title}
            sx={{ width: "100%", height: "100%", border: 0 }}
          />
        ) : (
          <>
            <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
              <Button
                onClick={() => {
                  setScale(1);
                  setActual(false);
                }}
              >
                Fit
              </Button>
              <Button
                onClick={() => {
                  setActual(true);
                  setScale(1);
                }}
              >
                Actual size
              </Button>
              <Tooltip title="Zoom in">
                <IconButton
                  aria-label="Zoom in"
                  onClick={() => {
                    setActual(false);
                    setScale((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 3));
                  }}
                >
                  <ZoomIn />
                </IconButton>
              </Tooltip>
              <Tooltip title="Zoom out">
                <IconButton
                  aria-label="Zoom out"
                  onClick={() => {
                    setActual(false);
                    setScale((s) => (s > 2 ? 2 : s > 1.5 ? 1.5 : 1));
                  }}
                >
                  <ZoomOut />
                </IconButton>
              </Tooltip>
              <Tooltip title="Rotate right">
                <IconButton
                  aria-label="Rotate right"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                >
                  <RotateRight />
                </IconButton>
              </Tooltip>
              <Button onClick={reset}>Reset view</Button>
            </Stack>
            <Box
              role="region"
              aria-label={imageRegionLabel}
              tabIndex={0}
              sx={{
                flex: 1,
                minHeight: 0,
                overflow: "auto",
                bgcolor: "var(--rd-fx-surface-raised)",
              }}
            >
              <Box
                sx={{
                  width: actual ? "max-content" : `${scale * 100}%`,
                  height: actual ? "max-content" : `${scale * 100}%`,
                  minWidth: "100%",
                  minHeight: "100%",
                  containerType: actual ? "normal" : "size",
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1fr)",
                  gridTemplateRows: "minmax(0, 1fr)",
                  placeItems: "center",
                }}
              >
                <Box
                  component="img"
                  src={src}
                  alt={title}
                  onError={onImageError}
                  sx={{
                    display: "block",
                    width: actual ? "auto" : rotation % 180 ? "100cqh" : "100%",
                    height: actual ? "auto" : rotation % 180 ? "100cqw" : "100%",
                    objectFit: "contain",
                    transform: `rotate(${rotation}deg)`,
                  }}
                />
              </Box>
            </Box>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
