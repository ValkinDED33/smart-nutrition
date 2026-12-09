import { lazy, Suspense } from "react";
import { Button } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { LoadingSkeleton, PageShell } from "@shared/ui";
import { useLanguage } from "@shared/language";
import type { AppLanguage } from "@shared/types/i18n";

const CompanionShopCard = lazy(() => import("@features/profile/CompanionShopCard"));

const copyByLanguage: Record<
  AppLanguage,
  {
    title: string;
    subtitle: string;
    back: string;
  }
> = {
  uk: {
    title: "Студія помічника",
    subtitle:
      "Безкоштовні роботи та колекційні образи за монети.",
    back: "Назад до помічника",
  },
  pl: {
    title: "Studio asystenta",
    subtitle:
      "Darmowe roboty i kolekcjonerskie wyglądy za monety.",
    back: "Wróć do asystenta",
  },
  en: {
    title: "Assistant studio",
    subtitle:
      "Free robots and collectible looks for coins.",
    back: "Back to assistant",
  },
};

const getCopy = (language: AppLanguage) => {
  switch (language) {
    case "uk":
      return copyByLanguage.uk;
    case "pl":
      return copyByLanguage.pl;
    case "en":
    default:
      return copyByLanguage.en;
  }
};

const CompanionShopPage = () => {
  const { appLanguage } = useLanguage();
  const copy = getCopy(appLanguage);

  return (
    <PageShell
      title={copy.title}
      subtitle={copy.subtitle}
      maxWidth={1480}
      compact
      action={
        <Button
          component={RouterLink}
          to="/coach"
          variant="outlined"
          startIcon={<ArrowLeft size={18} />}
        >
          {copy.back}
        </Button>
      }
    >
      <Suspense fallback={<LoadingSkeleton cards={4} bodyRows={3} />}>
        <CompanionShopCard />
      </Suspense>
    </PageShell>
  );
};

export default CompanionShopPage;
