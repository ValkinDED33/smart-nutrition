import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Button, Divider, Stack, Typography } from "@mui/material";
import { ChevronDown, Trash2 } from "lucide-react";
import type { AppDispatch, RootState } from "@app/store";
import type { MealEntry } from "@domain/meal/types";
import type { MealEntryDraft, MealEntryDraftCommandBody } from "../../../contracts/mealEntryDraft.mjs";
import { captureRemoteStateOwner, readCachedRemoteMeta, readCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { useLanguage } from "@shared/language";
import { MealEntryEditorPanel } from "./MealEntryEditorPanel";
import { mutateMealEntryDraftInCloud } from "./mealCloudSync";
import { getMealEntryDraftCopy } from "./mealEntryDraftCopy";

const DraftRow = ({ draft, entry }: { draft: MealEntryDraft; entry?: MealEntry }) => {
  const { appLanguage, t } = useLanguage();
  const copy = getMealEntryDraftCopy(appLanguage);
  const dispatch = useDispatch<AppDispatch>();
  const [owner] = useState(captureRemoteStateOwner);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false), mounted = useRef(false);
  const retry = useRef<{ body: MealEntryDraftCommandBody; baseVersion: string } | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const discard = async () => {
    if (busy.current || !owner.isCurrent() || owner.ownerUserId !== draft.ownerUserId) return;
    busy.current = true; setPending(true); setFailed(false);
    if (retry.current?.body.expectedRevision !== draft.revision) retry.current = {
      body: { expectedRevision: draft.revision, requestId: globalThis.crypto.randomUUID() },
      baseVersion: readCachedRemoteMeta({ allowStale: true })?.updatedAt ?? readCachedRemoteSnapshot()?.updatedAt ?? "",
    };
    try { await mutateMealEntryDraftInCloud(dispatch, "discard", draft.entryId, retry.current.body, retry.current.baseVersion); }
    catch { if (mounted.current && owner.isCurrent()) setFailed(true); }
    finally { busy.current = false; if (mounted.current && owner.isCurrent()) setPending(false); }
  };
  return <Stack spacing={1} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
    <Typography sx={{ fontWeight: 700 }}>{draft.product.name}</Typography>
    <Typography variant="body2" color="text.secondary">{draft.quantityInput || "-"} {draft.product.unit} · {t(`mealType.${draft.mealType}`)}</Typography>
    {entry ? <MealEntryEditorPanel entry={entry} draftOnly /> : <>
      <Alert severity="warning">{copy.orphan}</Alert>
      {draft.searchQuery ? <Typography variant="body2" color="text.secondary">{draft.searchQuery}</Typography> : null}
      {failed ? <Alert severity="error">{copy.failed}</Alert> : null}
      <Button color="error" startIcon={<Trash2 size={18} />} sx={{ minHeight: 44, alignSelf: "flex-start" }} disabled={pending} onClick={discard}>{copy.discard}</Button>
    </>}
  </Stack>;
};

export const MealEntryDraftList = () => {
  const { appLanguage } = useLanguage();
  const meal = useSelector((state: RootState) => state.meal);
  const ownerId = captureRemoteStateOwner().ownerUserId;
  const drafts = meal.entryDrafts?.filter((draft) => draft.ownerUserId === ownerId) ?? [];
  if (!drafts.length) return null;
  const copy = getMealEntryDraftCopy(appLanguage);
  return <Accordion disableGutters elevation={0} sx={{ background: "transparent", "&:before": { display: "none" } }}>
    <AccordionSummary expandIcon={<ChevronDown size={18} />} sx={{ minHeight: 44, px: 0 }}>
      <Typography component="h2" sx={{ fontWeight: 800 }}>{copy.title} ({drafts.length})</Typography>
    </AccordionSummary>
    <AccordionDetails sx={{ px: 0 }}>
      <Stack spacing={2} divider={<Divider />}>
        {drafts.map((draft) => <DraftRow key={`${draft.ownerUserId}:${draft.entryId}`} draft={draft} entry={meal.items.find((item) => item.id === draft.entryId)} />)}
      </Stack>
    </AccordionDetails>
  </Accordion>;
};
