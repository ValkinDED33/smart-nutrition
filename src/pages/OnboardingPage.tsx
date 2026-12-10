import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import { RefreshCw } from "lucide-react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { hasWomenHealthContext } from "@domain/profile/womenHealth";
import type { RootState } from "@app/store";
import { useOnboardingDraft } from "@features/onboarding/model/useOnboardingDraft";
import { normalizeOnboardingDraft } from "../../contracts/onboardingDraft.mjs";
import { useLanguage } from "@shared/language";
import { OnboardingAgePage } from "./onboarding/OnboardingAgePage";
import { OnboardingAssistantPage } from "./onboarding/OnboardingAssistantPage";
import { OnboardingFinishPage } from "./onboarding/OnboardingFinishPage";
import { OnboardingFrictionPage } from "./onboarding/OnboardingFrictionPage";
import { OnboardingGenderPage } from "./onboarding/OnboardingGenderPage";
import { OnboardingGoalPage } from "./onboarding/OnboardingGoalPage";
import { OnboardingGuide } from "./onboarding/OnboardingGuide";
import { OnboardingHeightPage } from "./onboarding/OnboardingHeightPage";
import { OnboardingMotivationPage } from "./onboarding/OnboardingMotivationPage";
import { OnboardingNamePage } from "./onboarding/OnboardingNamePage";
import { OnboardingWeightPage } from "./onboarding/OnboardingWeightPage";
import { OnboardingWelcomePage } from "./onboarding/OnboardingWelcomePage";
import { OnboardingWomenHealthPage } from "./onboarding/OnboardingWomenHealthPage";
import { OnboardingChoicePage } from "./onboarding/OnboardingChoicePage";
import { normalizeSelectedGoals, stepPaths, type OnboardingState } from "./onboarding/types";

const draftCopy = {
  uk: { saving: "Зберігаємо відповіді...", saved: "Відповіді збережено", error: "Відповіді ще не збережено. Повторіть спробу перед виходом.", retry: "Повторити збереження", invalid: "Перевірте введене значення. Ці зміни ще не збережено." },
  pl: { saving: "Zapisujemy odpowiedzi...", saved: "Odpowiedzi zapisane", error: "Odpowiedzi nie zostały zapisane. Spróbuj ponownie przed wyjściem.", retry: "Ponów zapis", invalid: "Sprawdź wpisaną wartość. Te zmiany nie zostały zapisane." },
  en: { saving: "Saving answers...", saved: "Answers saved", error: "Answers have not been saved. Try again before leaving.", retry: "Retry saving", invalid: "Check the entered value. These changes have not been saved." },
};

const OnboardingContent = ({ userId }: { userId: string }) => {
  const user = useSelector((state: RootState) => state.auth.user)!;
  const profile = useSelector((state: RootState) => state.profile);
  const { appLanguage } = useLanguage();
  const location = useLocation();
  const step = location.pathname.split("/").at(-1) ?? "choice";
  const onboardingCompleted = Boolean(profile.assistant.onboarding.completedAt);
  const initialState = useMemo<OnboardingState>(() => {
    const saved = onboardingCompleted ? null : normalizeOnboardingDraft(profile.onboardingDraft, userId);
    const women = user.gender === "female" || hasWomenHealthContext(profile.womenHealth);
    const onboarding = profile.assistant.onboarding;
    const tone = profile.assistant.tone;
    return {
      assistantName: profile.assistant.name.trim(), assistantAvatar: profile.assistant.companionKind,
      personality: tone === "focused" ? "strict" : tone === "playful" ? "energetic" : tone === "calm" ? "calm" : tone === "scientific" ? "scientific" : "supportive",
      name: onboarding.preferredName.trim() || user.name || "", age: user.age ?? 25, gender: women ? "female" : user.gender ?? "male",
      womenHealthMode: women ? profile.womenHealth.mode : "none",
      pregnancyWeek: women ? profile.womenHealth.pregnancyWeek : null,
      pregnancyDay: women ? profile.womenHealth.pregnancyDay : null,
      dueDate: women ? profile.womenHealth.dueDate?.slice(0, 10) ?? "" : "",
      lastPeriodStartDate: women ? profile.womenHealth.lastPeriodStartDate?.slice(0, 10) ?? "" : "",
      doctorConfirmed: women && profile.womenHealth.doctorConfirmed,
      womenHealthNotes: women ? profile.womenHealth.notes : "",
      motherEyeColor: profile.personalDetails.eyeColor, partnerEyeColor: profile.womenHealth.partnerEyeColor,
      motherZodiac: profile.womenHealth.motherZodiac, fatherZodiac: profile.womenHealth.fatherZodiac,
      motherChineseZodiac: profile.womenHealth.motherChineseZodiac, fatherChineseZodiac: profile.womenHealth.fatherChineseZodiac,
      height: user.height ?? 175, weight: user.weight ?? profile.weightHistory.at(-1)?.weight ?? 70,
      goal: user.goal ?? profile.goal ?? "maintain",
      selectedGoals: normalizeSelectedGoals(onboarding.goalSelections.length ? onboarding.goalSelections : [onboarding.primaryGoalNote === "healthy" ? "healthy" : user.goal ?? profile.goal ?? "maintain"]),
      primaryGoalNote: onboarding.primaryGoalNote, mainFriction: onboarding.mainFriction,
      mainFrictions: onboarding.mainFrictions.filter((item) => item !== "unknown"),
      motivationStyle: onboarding.motivationStyle, motivationStyles: onboarding.motivationStyles,
      supportNote: onboarding.supportNote, personalizationCompleted: false,
      ...saved?.answers,
    };
  }, [onboardingCompleted, profile, user, userId]);
  const edited = useRef(false);
  const [state, setState] = useState(initialState);
  const draft = useOnboardingDraft(userId, profile, step, appLanguage);
  // eslint-disable-next-line security/detect-object-injection -- LanguageProvider validates appLanguage to uk/pl/en.
  const copy = draftCopy[appLanguage];
  const updateState = (patch: Partial<OnboardingState>) => {
    edited.current = true;
    setState((current) => ({ ...current, ...patch }));
    draft.edit(patch);
  };
  useEffect(() => { if (!edited.current && !onboardingCompleted) setState(initialState); }, [initialState, onboardingCompleted]);
  const stepProps = { state, updateState, draftControl: draft };
  if (onboardingCompleted) return <Navigate to="/dashboard" replace />;

  return <>
    <OnboardingGuide state={state} />
    {(draft.status !== "idle" || draft.invalidInput) && <Stack data-onboarding-draft-status="true" sx={{ maxWidth: 560, width: "100%", mx: "auto", px: 1, mb: 1 }}>
      {draft.status === "error" ? <Alert severity="warning" sx={{ flexWrap: "wrap", "& .MuiAlert-action": { m: 0, p: 0, width: { xs: "100%", sm: "auto" } } }} action={<Button size="small" startIcon={<RefreshCw size={16} />} onClick={draft.retry} sx={{ minHeight: 44, whiteSpace: "normal", width: { xs: "100%", sm: "auto" } }}>{copy.retry}</Button>}>{copy.error}</Alert>
        : draft.invalidInput ? <Alert severity="warning">{copy.invalid}</Alert>
          : <Typography role="status" aria-live="polite" color="text.secondary" variant="body2">{draft.status === "saved" ? copy.saved : copy.saving}</Typography>}
    </Stack>}
    <Routes>
      <Route index element={<Navigate to={stepPaths.choice} replace />} />
      <Route path="welcome" element={<OnboardingWelcomePage />} />
      <Route path="choice" element={<OnboardingChoicePage {...stepProps} />} />
      <Route path="assistant" element={<OnboardingAssistantPage {...stepProps} />} />
      <Route path="name" element={<OnboardingNamePage {...stepProps} />} />
      <Route path="age" element={<OnboardingAgePage {...stepProps} />} />
      <Route path="gender" element={<OnboardingGenderPage {...stepProps} />} />
      <Route path="women-health" element={<OnboardingWomenHealthPage {...stepProps} />} />
      <Route path="height" element={<OnboardingHeightPage {...stepProps} />} />
      <Route path="goal" element={<OnboardingGoalPage {...stepProps} />} />
      <Route path="weight" element={<OnboardingWeightPage {...stepProps} />} />
      <Route path="friction" element={<OnboardingFrictionPage {...stepProps} />} />
      <Route path="motivation" element={<OnboardingMotivationPage {...stepProps} />} />
      <Route path="finish" element={<OnboardingFinishPage {...stepProps} />} />
      <Route path="*" element={<Navigate to={stepPaths.choice} replace />} />
    </Routes>
  </>;
};

const OnboardingPage = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  return user ? <OnboardingContent key={user.id} userId={user.id} /> : <Navigate to="/login" replace />;
};
export default OnboardingPage;
