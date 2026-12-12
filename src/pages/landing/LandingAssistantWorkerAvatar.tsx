import type { AssistantAvatarMood } from "../../shared/components/AssistantAvatar";
import { Box } from "@mui/material";
import { AssistantAvatar } from "../../shared/components/AssistantAvatar";

const LANDING_DEFAULT_COMPANION_KIND = "robot";

const LANDING_ASSISTANT_WORKER_TEST_ID = "landing-assistant-worker-avatar";

export const LandingAssistantWorkerAvatar = ({
  name,
  mood = "happy",
  size,
}: {
  name: string;
  mood?: AssistantAvatarMood;
  size?: number;
}) => (
  <Box data-landing-assistant-worker-avatar={LANDING_ASSISTANT_WORKER_TEST_ID}>
    <AssistantAvatar
      name={name}
      variant={LANDING_DEFAULT_COMPANION_KIND}
      mood={mood}
      size={size}
      active
    />
  </Box>
);
