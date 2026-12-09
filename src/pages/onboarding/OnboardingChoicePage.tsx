import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Alert, Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import type { RootState } from "../../app/store";
import profileReducer, {
  setAssistantCustomization,
  setProfileLanguage,
} from "../../features/profile/profileSlice";
import { getProfileCloudActionCopy } from "../../features/profile/profileCloudActionCopy";
import { useProfileCloudAction } from "../../features/profile/useProfileCloudAction";
import { clearPreAuthOnboardingDraft } from "../../features/onboarding/model/onboardingDraft";
import { useLanguage } from "../../shared/language";
import { AuthAssistantIntro } from "../../shared/ui";
import { cardSx, shellSx, stepPaths, type OnboardingStepProps } from "./types";

const choiceCopy = {
  uk: {
    title: "Заповнити анкету зараз?",
    body:
      "Це займе кілька хвилин і допоможе одразу налаштувати калорії, цілі та підказки помічника.",
    companion: "Ваш AI-помічник вже готовий підлаштувати план під ваш ритм.",
    chips: ["Калорії без ручної математики", "Вода і нагадування", "Підказки AI"],
    start: "Так, заповнити зараз",
    resume: "Продовжити анкету",
    later: "Пізніше",
    savingLater: "Зберігаю вибір...",
  },
  pl: {
    title: "Uzupełnić ankietę teraz?",
    body:
      "To zajmie kilka minut i od razu pomoże ustawić kalorie, cele oraz podpowiedzi asystenta.",
    companion: "Twój asystent AI jest gotowy dopasować plan do Twojego rytmu.",
    chips: ["Kalorie bez ręcznej matematyki", "Woda i przypomnienia", "Wskazówki AI"],
    start: "Tak, wypełnij teraz",
    resume: "Kontynuuj ankietę",
    later: "Później",
    savingLater: "Zapisuję wybór...",
  },
  en: {
    title: "Complete your profile now?",
    body:
      "It takes a few minutes and helps set calories, goals, and assistant guidance right away.",
    companion: "Your AI assistant is ready to tune the plan around your rhythm.",
    chips: ["Calories without manual math", "Water and reminders", "AI guidance"],
    start: "Yes, do it now",
    resume: "Continue questionnaire",
    later: "Later",
    savingLater: "Saving choice...",
  },
} as const;

const getChoiceCopy = (language: ReturnType<typeof useLanguage>["appLanguage"]) => {
  switch (language) {
    case "pl":
      return choiceCopy.pl;
    case "en":
      return choiceCopy.en;
    case "uk":
    default:
      return choiceCopy.uk;
  }
};

export const OnboardingChoicePage = ({ state, draftControl }: OnboardingStepProps) => {
  const navigate = useNavigate();
  const user = useSelector((rootState: RootState) => rootState.auth.user);
  const profile = useSelector((rootState: RootState) => rootState.profile);
  const { appLanguage, completeOnboarding } = useLanguage();
  const copy = getChoiceCopy(appLanguage);
  const profileAction = useProfileCloudAction(getProfileCloudActionCopy(appLanguage), draftControl?.scope);

  const finishLater = async () => {
    if (!user || profileAction.saving) {
      if (!user) {
        navigate("/register", { replace: true });
      }
      return;
    }

    let baseProfile = profile;
    try { if (draftControl) baseProfile = await draftControl.prepareCompletion(); }
    catch { draftControl?.completionFailed(); return; }
    const completedAt = new Date().toISOString();
    const nextProfile = { ...profileReducer(
      profileReducer(baseProfile, setProfileLanguage(appLanguage)),
      setAssistantCustomization({
        onboarding: {
          ...baseProfile.assistant.onboarding,
          preferredName:
            baseProfile.assistant.onboarding.preferredName.trim() || user.name.trim(),
          primaryGoalNote: state.primaryGoalNote,
          goalSelections: state.selectedGoals,
          mainFriction: state.mainFriction,
          mainFrictions: state.mainFrictions,
          motivationStyle: state.motivationStyle,
          motivationStyles: state.motivationStyles,
          supportNote: state.supportNote,
          completedAt,
        },
      })
    ), onboardingDraft: null };

    try {
      const saved = await profileAction.runProfileStateSave(nextProfile, completedAt, (fresh) => ({
        ...fresh, languagePreference: appLanguage, onboardingDraft: null,
        assistant: { ...fresh.assistant, onboarding: nextProfile.assistant.onboarding },
      }));
      if (!saved) { draftControl?.completionFailed(); return; }
      clearPreAuthOnboardingDraft();
      completeOnboarding();
      navigate("/dashboard", { replace: true });
    } catch {
      draftControl?.completionFailed();
      // useProfileCloudAction exposes the localized error below. Do not navigate
      // until the backend confirms that onboarding can be resumed later.
    }
  };

  return (
    <Box sx={shellSx}>
      <Paper
        elevation={0}
        className="sn-companion-panel"
        sx={{
          ...cardSx,
          position: "relative",
          overflow: "hidden",
          borderColor: "var(--sn-border-strong)",
          background: "var(--sn-companion-hero)",
          "& > *": {
            position: "relative",
            zIndex: 1,
          },
        }}
      >
        <Stack spacing={3}>
          <AuthAssistantIntro
            eyebrow="Smart Nutrition"
            title={copy.title}
            subtitle={copy.body}
            mood="coach"
            size={92}
            capabilities={copy.chips}
          />

          <Box
            sx={{
              p: 2,
              borderRadius: 1,
              border: "1px solid var(--sn-border-soft)",
              backgroundColor: "var(--sn-surface-glass)",
            }}
          >
            <Typography sx={{ fontWeight: 900, mb: 1 }}>{copy.companion}</Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {copy.chips.map((chip) => (
                <Chip
                  key={chip}
                  label={chip}
                  size="small"
                  sx={{
                    border: "1px solid var(--sn-border-soft)",
                    backgroundColor: "var(--sn-surface-elevated)",
                    color: "var(--sn-text-primary)",
                    fontWeight: 850,
                  }}
                />
              ))}
            </Stack>
          </Box>

          <Stack spacing={1.2}>
            {profileAction.error && (
              <Alert severity="error" sx={{ borderRadius: 1 }}>
                {profileAction.error}
              </Alert>
            )}
            <Button
              variant="contained"
              size="large"
              onClick={() => navigate(draftControl?.savedStep && draftControl.savedStep !== "choice" ? `/onboarding/${draftControl.savedStep}` : stepPaths.gender)}
              disabled={profileAction.saving || draftControl?.completing}
              sx={{ borderRadius: 999, textTransform: "none", fontWeight: 900 }}
            >
              {draftControl?.savedStep && draftControl.savedStep !== "choice" ? copy.resume : copy.start}
            </Button>
            <Button
              variant="outlined"
              size="large"
              onClick={() => void finishLater()}
              disabled={profileAction.saving || draftControl?.completing}
              startIcon={
                profileAction.saving ? <CircularProgress size={18} color="inherit" /> : undefined
              }
              data-onboarding-finish-later="backend-confirmed"
              sx={{ borderRadius: 999, textTransform: "none", fontWeight: 800 }}
            >
              {profileAction.saving ? copy.savingLater : copy.later}
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
};
