import { Stack, Typography } from "@mui/material";
import { useLanguage } from "@shared/language";

const supplementSafetyCopy = {
  uk: {
    title: "Добавки та ліки",
    body: "Помічник не призначає добавки й не підбирає дозу або час прийому. Схему прийому узгоджуйте з лікарем.",
    note: "Збережене нагадування не означає, що призначення або взаємодії перевірено.",
  },
  pl: {
    title: "Suplementy i leki",
    body: "Asystent nie zaleca suplementów ani nie dobiera dawki lub pory przyjmowania. Schemat przyjmowania ustal z lekarzem.",
    note: "Zapisane przypomnienie nie oznacza, że zalecenie lub interakcje zostały zweryfikowane.",
  },
  en: {
    title: "Supplements and medication",
    body: "The assistant does not prescribe supplements or choose a dose or time to take them. Agree on a schedule with your clinician.",
    note: "A saved reminder does not mean the prescription or interactions have been checked.",
  },
} as const;

const SupplementRecommendationCard = () => {
  const { appLanguage } = useLanguage();
  // eslint-disable-next-line security/detect-object-injection -- LanguageProvider validates appLanguage to uk/pl/en.
  const copy = supplementSafetyCopy[appLanguage];

  return (
    <Stack component="section" data-supplement-safety="true" spacing={0.5}
      sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
      <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700 }}>
        {copy.title}
      </Typography>
      <Typography variant="body2">{copy.body}</Typography>
      <Typography variant="body2" color="text.secondary">{copy.note}</Typography>
    </Stack>
  );
};

export default SupplementRecommendationCard;
