import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { CommunityHubCard } from "@features/community/CommunityHubCard";
import { getCommunityDirectCopy } from "@features/community/communityDirectCopy";
import { useLanguage } from "@shared/language";
import { buildLazyModuleRecoveryCopy, LazyModuleBoundary, LoadingSkeleton, PageShell, SectionTabs } from "@shared/ui";

const LearningHubCard = lazy(() => import("@features/education/LearningHubCard").then((module) => ({ default: module.LearningHubCard })));

const CommunityPage = () => {
  const { appLanguage } = useLanguage();
  const copy = getCommunityDirectCopy(appLanguage);
  const recoveryCopy = buildLazyModuleRecoveryCopy(appLanguage, copy.learning);
  const [searchParams, setSearchParams] = useSearchParams();
  const section = searchParams.get("section") === "learning" ? "learning" : "community";
  return <PageShell title={copy.title} compact>
    <SectionTabs sections={[{ id: "community", label: copy.title }, { id: "learning", label: copy.learning }]}
      activeSection={section} ariaLabel={copy.title} onChange={(value) => setSearchParams((current) => {
        const next = new URLSearchParams(current); next.set("section", value); return next;
      })} />
    {section === "community" ? <CommunityHubCard /> : <LazyModuleBoundary errorTitle={recoveryCopy.errorTitle} errorBody={recoveryCopy.errorBody} reloadLabel={recoveryCopy.reloadLabel} resetKey="community-learning">
          <Suspense fallback={<LoadingSkeleton />}><LearningHubCard /></Suspense>
        </LazyModuleBoundary>}
  </PageShell>;
};

export default CommunityPage;
