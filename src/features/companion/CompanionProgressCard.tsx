import { Alert, Box, Button, Chip, IconButton, LinearProgress, Stack, Tooltip, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { useCurrentDate } from "@shared/lib/useCurrentDate";
import type { AppDispatch, RootState } from "../../app/store";
import { buildDailyContext } from "@domain/meal/dailyContext";
import { buildAssistantPersonalizationPlan } from "@core/assistant/personalizationPlan";
import { selectMealItems } from "../meal/selectors";
import { selectDailyMacroTargets } from "../profile/selectors";
import { useLanguage } from "../../shared/language";
import { SectionCard, SectionHeader } from "@shared/ui";
import { buildCompanionProgressCardModel } from "./companionProgressCardModel";
import { refreshCompanionProgressInCloud } from "./companionCloudSync";

const labels = {
  uk: { title: "Розвиток помічника", level: "Рівень", xp: "XP", coins: "Монети", refresh: "Оновити прогрес", loading: "Завантаження прогресу", failed: "Не вдалося оновити прогрес. Спробуйте ще раз.", cached: "Останній збережений прогрес", max: "Максимальний рівень", achievements: "Останні досягнення", empty: "Досягнень поки немає", finish: "Завершити анкету", memory: "Пам’ять і відповіді профілю" },
  pl: { title: "Rozwój asystenta", level: "Poziom", xp: "XP", coins: "Monety", refresh: "Odśwież postęp", loading: "Ładowanie postępu", failed: "Nie udało się odświeżyć postępu. Spróbuj ponownie.", cached: "Ostatni zapisany postęp", max: "Maksymalny poziom", achievements: "Ostatnie osiągnięcia", empty: "Brak osiągnięć", finish: "Dokończ ankietę", memory: "Pamięć i odpowiedzi profilu" },
  en: { title: "Assistant progress", level: "Level", xp: "XP", coins: "Coins", refresh: "Refresh progress", loading: "Loading progress", failed: "Could not refresh progress. Please try again.", cached: "Last saved progress", max: "Maximum level", achievements: "Recent achievements", empty: "No achievements yet", finish: "Finish questionnaire", memory: "Memory and profile answers" },
};
const START = "flex-start";

const CompanionProgressCard = ({ embedded = false }: { embedded?: boolean }) => {
  const now = useCurrentDate();
  const dispatch = useDispatch<AppDispatch>();
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const companion = useSelector((state: RootState) => state.companion);
  const profile = useSelector((state: RootState) => state.profile);
  const water = useSelector((state: RootState) => state.water);
  const items = useSelector(selectMealItems);
  const macroTargets = useSelector(selectDailyMacroTargets);
  const { appLanguage } = useLanguage();
  const copy = appLanguage === "pl" ? labels.pl : appLanguage === "en" ? labels.en : labels.uk;
  const progressQuery = useQuery({
    queryKey: ["companion-progress", userId], enabled: Boolean(userId), retry: false, staleTime: 30_000,
    queryFn: ({ signal }) => refreshCompanionProgressInCloud(dispatch, { userId: userId! }, signal),
  });
  const confirmed = Boolean(userId && companion.serverUserId === userId && companion.serverRevision);
  const model = buildCompanionProgressCardModel(confirmed ? companion : null);
  const context = buildDailyContext({ items, dailyCalories: profile.dailyCalories, macroTargets,
    waterConsumedMl: water.consumedMl, waterLastLoggedOn: water.lastLoggedOn, waterTargetMl: water.dailyWaterGoal,
    waterHistory: water.history, now });
  const nextStep = buildAssistantPersonalizationPlan(profile.assistant.onboarding, appLanguage, { context, now }).nextStep;
  const stats = [{ label: copy.level, value: model.level }, { label: copy.xp, value: model.xp }, { label: copy.coins, value: model.coins }];
  const content = <Stack spacing={2}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
      <SectionHeader title={copy.title} />
      <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={!userId || progressQuery.isFetching} onClick={() => void progressQuery.refetch()}><RefreshCw size={18} /></IconButton></span></Tooltip>
    </Stack>
    {progressQuery.isFetching && <Typography role="status" variant="body2">{copy.loading}</Typography>}
    {progressQuery.isError && <Alert severity="warning">{copy.failed}{confirmed && <> {copy.cached}.</>}</Alert>}
    {confirmed && <>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1 }}>
        {stats.map((stat) => <Box key={stat.label} sx={{ minWidth: 0, py: 1 }}>
          <Typography color="text.secondary" variant="caption">{stat.label}</Typography>
          <Typography component="p" variant="h6" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{stat.value.toLocaleString(appLanguage)}</Typography>
        </Box>)}
      </Box>
      <Stack spacing={0.75}>
        <Typography variant="body2">{model.nextLevelXp === null ? copy.max : `${model.xp} / ${model.nextLevelXp} ${copy.xp}`}</Typography>
        <LinearProgress aria-label={copy.xp} variant="determinate" value={model.progressPercent} sx={{ height: 8, borderRadius: 1 }} />
      </Stack>
      <Typography variant="subtitle2">{copy.achievements}</Typography>
      {model.recentAchievements.length ? <Stack direction="row" gap={1} useFlexGap flexWrap="wrap">
        {model.recentAchievements.map((achievement) => <Chip key={achievement.id} label={achievement.title} variant="outlined" sx={{ maxWidth: "100%", height: "auto", "& .MuiChip-label": { whiteSpace: "normal", py: 0.5 } }} />)}
      </Stack> : <Typography color="text.secondary" variant="body2">{copy.empty}</Typography>}
    </>}
    <Stack spacing={1} sx={{ borderTop: "1px solid var(--sn-border-soft)", pt: 1.5 }}>
      {profile.assistant.onboarding.completedAt && nextStep ? <>
        <Typography color="text.secondary" variant="body2">{nextStep.reason}</Typography>
        <Button component={Link} to={nextStep.href} endIcon={<ArrowRight size={17} />} sx={{ alignSelf: START, textAlign: "left" }}>{nextStep.label}</Button>
      </> : <Button component={Link} to="/onboarding/finish" endIcon={<ArrowRight size={17} />} sx={{ alignSelf: START }}>{copy.finish}</Button>}
      <Button component={Link} to="/coach?section=memory" sx={{ alignSelf: START, textAlign: "left" }}>{copy.memory}</Button>
    </Stack>
  </Stack>;
  return embedded ? content : <SectionCard tone="premium">{content}</SectionCard>;
};

export default CompanionProgressCard;
