import { useId, useState, type ReactNode } from "react";
import { Box, Typography } from "@mui/material";
import { ChevronDown } from "lucide-react";

export const ProfileSettingsDisclosure = ({ label, children, initiallyOpen = false }: {
  label: string;
  children: ReactNode;
  initiallyOpen?: boolean;
}) => {
  const [open, setOpen] = useState(initiallyOpen);
  const [visited, setVisited] = useState(initiallyOpen);
  const contentId = useId();

  return (
    <Box component="details" open={open}
      onToggle={(event) => {
        const nextOpen = event.currentTarget.open;
        setOpen(nextOpen);
        if (nextOpen) setVisited(true);
      }}
      sx={{ minWidth: 0, borderTop: "1px solid var(--sn-border-soft)",
        "& > summary::-webkit-details-marker": { display: "none" },
        "&[open] > summary svg": { transform: "rotate(180deg)" } }}>
      <Box component="summary" aria-expanded={open} aria-controls={contentId}
        sx={{ minHeight: 44, py: 1, px: 0.5, boxSizing: "border-box", cursor: "pointer", listStyle: "none",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1,
          "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: -2 } }}>
        <Typography component="span" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{label}</Typography>
        <ChevronDown size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
      </Box>
      <Box id={contentId} sx={{ pt: 1 }}>{visited ? children : null}</Box>
    </Box>
  );
};
