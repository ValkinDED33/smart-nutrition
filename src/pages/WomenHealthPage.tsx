import { lazy, Suspense } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "@app/store";
import { hasWomenHealthContext, isWomenHealthVisibleForGender } from "@domain/profile/womenHealth";
import { EcosystemPulse } from "@features/assistant/EcosystemPulse";
import { buildLazyModuleRecoveryCopy, LazyModuleBoundary, LoadingSkeleton, PageShell } from "@shared/ui";
import { useLanguage } from "@shared/language";
import type { AppLanguage } from "@shared/types/i18n";

const WomenHealthOverviewCard = lazy(() =>
  import("../features/profile/WomenHealthOverviewCard")
);

const copyByLanguage: Record<AppLanguage, { title: string; subtitle: string; familyTitle: string; familySubtitle: string }> = {
  uk: {
    title: "Жiноче здоров'я",
    subtitle:
      "Цикл, вагiтнiсть, партнер, пiсля пологiв i родиннi сценарiї в одному центрi.",
    familyTitle: "Сімейний доступ",
    familySubtitle: "Підключення партнера і спільний календар вагітності.",
  },
  pl: {
    title: "Zdrowie kobiet",
    subtitle: "Cykl, ciaza, partner, polog i rodzinne scenariusze w jednym centrum.",
    familyTitle: "Dostęp rodzinny",
    familySubtitle: "Połączenie z partnerem i wspólny kalendarz ciąży.",
  },
  en: {
    title: "Women's health",
    subtitle: "Cycle, pregnancy, partner, postpartum, and family scenarios in one center.",
    familyTitle: "Family access",
    familySubtitle: "Partner connection and a shared pregnancy timeline.",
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

const WomenHealthPage = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  const womenHealth = useSelector((state: RootState) => state.profile.womenHealth);
  const { appLanguage } = useLanguage();
  const copy = getCopy(appLanguage);
  const isOwner = isWomenHealthVisibleForGender(user?.gender) || hasWomenHealthContext(womenHealth);
  const title = isOwner ? copy.title : copy.familyTitle;
  const recoveryCopy = buildLazyModuleRecoveryCopy(appLanguage, title);

  return (
    <PageShell
      title={title}
      subtitle={isOwner ? copy.subtitle : copy.familySubtitle}
      assistantHint={<EcosystemPulse focus="profile" />}
      compact
    >
      <LazyModuleBoundary
        errorTitle={recoveryCopy.errorTitle}
        errorBody={recoveryCopy.errorBody}
        reloadLabel={recoveryCopy.reloadLabel}
        resetKey="route:women-health"
      >
        <Suspense fallback={<LoadingSkeleton cards={3} chart bodyRows={3} />}>
          <WomenHealthOverviewCard />
        </Suspense>
      </LazyModuleBoundary>
    </PageShell>
  );
};

export default WomenHealthPage;
