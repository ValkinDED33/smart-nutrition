import type { landingCopy, LandingLanguage } from "./landingCopy";
import { Box, Stack, Typography, Button } from "@mui/material";
import { START_ALIGN } from "./landingScene";
import { Link } from "react-router-dom";

export const FinalCta = ({
  copy,
}: {
  copy: (typeof landingCopy)[LandingLanguage];
}) => (
  <Box
    id="about"
    component="section"
    sx={{
      borderTop: "1px solid var(--sn-border-soft)",
      pt: { xs: 2, md: 3 },
      scrollMarginTop: 88,
    }}
  >
    <Stack
      direction={{ xs: "column", md: "row" }}
      spacing={2}
      alignItems={{ xs: START_ALIGN, md: "center" }}
      justifyContent="space-between"
    >
      <Stack spacing={0.7}>
        <Typography component="h2" sx={{ fontWeight: 900, fontSize: { xs: 23, md: 30 }, lineHeight: 1.2 }}>
          {copy.finalTitle}
        </Typography>
        <Typography
          color="text.secondary"
          sx={{ maxWidth: 720, lineHeight: 1.5, fontSize: { xs: 14, md: 16 } }}
        >
          {copy.finalBody}
        </Typography>
      </Stack>
      <Button
        component={Link}
        to="/register"
        variant="contained"
        size="large"
        sx={{ px: 3, minHeight: 44, flexShrink: 0 }}
      >
        {copy.primary}
      </Button>
    </Stack>
  </Box>
);
