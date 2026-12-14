import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import { RefreshCw, Send } from "lucide-react";
import type { AppDispatch, RootState } from "@app/store";
import type { MealTemplate } from "@domain/meal/types";
import { getProductDisplayName } from "@domain/products/productDisplay";
import { catalogRecipesApi, PlatformApiError } from "@shared/api/platform";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { useLanguage } from "@shared/language";
import { normalizeCatalogRecipeContent, type CatalogRecipeItem, type CatalogRecipeCommand } from "../../../contracts/catalogRecipe.mjs";
import { saveMealTemplateToCloud } from "./mealCloudSync";
import { getCatalogRecipeCopy } from "./catalogRecipeCopy";

interface Props { template: MealTemplate; requiresSave?: boolean; onClose: () => void }
export const RecipePublicationDialog = ({ template, requiresSave = false, onClose }: Props) => {
  const [owner] = useState(captureRemoteStateOwner);
  const [busy, setBusy] = useState(false);
  const { appLanguage } = useLanguage(); const copy = getCatalogRecipeCopy(appLanguage);
  const source = useQuery({ queryKey: ["catalog-recipes", owner.ownerUserId, owner.epoch, "source", template.id],
    queryFn: ({ signal }) => catalogRecipesApi.own(template.id, owner, signal), enabled: Boolean(owner.ownerUserId) && owner.isCurrent(), retry: false, staleTime: 0 });
  if (!owner.isCurrent()) return null;
  return <Dialog open onClose={() => { if (!busy) onClose(); }} disableEscapeKeyDown={busy} fullWidth maxWidth="sm" aria-labelledby="recipe-publication-title">
    <DialogTitle id="recipe-publication-title">{copy.share}</DialogTitle>
    {source.isPending ? <DialogContent><Typography role="status">{copy.loading}</Typography></DialogContent> : source.isError ?
      <DialogContent><Alert severity="error" action={<Button onClick={() => void source.refetch()}>{copy.retry}</Button>}>{copy.error}</Alert></DialogContent> :
      <RecipePublicationEditor template={template} initial={source.data ?? null} requiresSave={requiresSave} onClose={onClose} onBusyChange={setBusy} />}
    {(source.isPending || source.isError) && <DialogActions><Button onClick={onClose} sx={{ minHeight: 44 }}>{copy.close}</Button></DialogActions>}
  </Dialog>;
};

const RecipePublicationEditor = ({ template, initial, requiresSave, onClose, onBusyChange }: Props & { initial: CatalogRecipeItem | null; onBusyChange: (value: boolean) => void }) => {
  const [owner] = useState(captureRemoteStateOwner); const mounted = useRef(false), busy = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const dispatch = useDispatch<AppDispatch>(); const meal = useSelector((state: RootState) => state.meal);
  const { appLanguage } = useLanguage(); const copy = getCatalogRecipeCopy(appLanguage); const client = useQueryClient();
  const [title, setTitle] = useState(initial?.content.title ?? template.name);
  const [description, setDescription] = useState(initial?.content.description ?? "");
  const [steps, setSteps] = useState(initial?.content.steps.join("\n") ?? "");
  const [version, setVersion] = useState(initial?.version ?? null);
  const [status, setStatus] = useState(initial?.status ?? null);
  const [reviewReason, setReviewReason] = useState(initial?.reason ?? null);
  const [error, setError] = useState<"failed" | "conflict" | null>(null);
  const [pending, setPending] = useState(false), [confirmed, setConfirmed] = useState(false);
  useEffect(() => { onBusyChange(pending); return () => onBusyChange(false); }, [onBusyChange, pending]);
  const attempt = useRef<{ key: string; command: CatalogRecipeCommand } | null>(null);
  const privateSaved = useRef(!requiresSave);
  const current = () => mounted.current && owner.isCurrent() && Boolean(owner.ownerUserId);
  const content = normalizeCatalogRecipeContent({ title, description, steps: steps.split("\n").map((step) => step.trim()).filter(Boolean), mealType: template.mealType, items: template.items });
  const submit = async () => {
    if (!current() || busy.current || !content) return;
    const key = JSON.stringify({ content, version });
    if (attempt.current?.key !== key) attempt.current = { key, command: { operation: "submit", sourceTemplateId: template.id,
      expectedVersion: version, requestId: globalThis.crypto.randomUUID(), content } };
    const command = attempt.current.command;
    busy.current = true; setPending(true); setError(null);
    try {
      if (!privateSaved.current) { await saveMealTemplateToCloud(dispatch, meal, template); if (!current()) return; privateSaved.current = true; }
      const saved = await catalogRecipesApi.mutate(owner, command);
      if (!current()) return;
      setVersion(saved.item.version); setStatus(saved.item.status); setReviewReason(saved.item.reason ?? null); setConfirmed(true); attempt.current = null;
      await client.invalidateQueries({ queryKey: ["catalog-recipes", owner.ownerUserId, owner.epoch] });
    } catch (failure) { if (current()) setError(failure instanceof PlatformApiError && failure.code === "STATE_CONFLICT" ? "conflict" : "failed"); }
    finally { busy.current = false; if (current()) setPending(false); }
  };
  const refresh = async () => {
    if (!current() || busy.current) return; busy.current = true; setPending(true);
    try {
      const saved = await catalogRecipesApi.own(template.id, owner);
      if (!current()) return; setVersion(saved?.version ?? null); setStatus(saved?.status ?? null); setReviewReason(saved?.reason ?? null); attempt.current = null; setError(null);
    } catch { if (current()) setError("failed"); }
    finally { busy.current = false; if (current()) setPending(false); }
  };
  if (!owner.isCurrent()) return null;
  return <>
    <DialogContent sx={{ minWidth: 0 }}><Stack spacing={2}>
      {status && <Alert severity={status === "rejected" ? "warning" : "info"}>{status === "pending" ? copy.pending : status === "approved" ? copy.approved : status === "rejected" ? copy.rejected : copy.withdrawn}
        {reviewReason && <Typography variant="body2">{reviewReason}</Typography>}</Alert>}
      {!confirmed && <Typography variant="body2" color="text.secondary">{copy.privateFirst}</Typography>}
      {error && <Alert severity="error" action={error === "conflict" ? <Button startIcon={<RefreshCw size={16} />} disabled={pending} onClick={() => void refresh()}>{copy.refresh}</Button> : undefined}>{error === "conflict" ? copy.conflict : copy.error}</Alert>}
      {!confirmed ? <>
        <TextField label={copy.title} value={title} onChange={(event) => setTitle(event.target.value)} disabled={pending} slotProps={{ htmlInput: { maxLength: 160 } }} />
        <TextField label={copy.description} multiline minRows={2} value={description} onChange={(event) => setDescription(event.target.value)} disabled={pending} slotProps={{ htmlInput: { maxLength: 2000 } }} />
        <TextField label={copy.steps} multiline minRows={3} value={steps} onChange={(event) => setSteps(event.target.value)} disabled={pending} slotProps={{ htmlInput: { maxLength: 20000 } }} />
        <Typography variant="subtitle2">{copy.ingredients}</Typography>
        {template.items.map((item, index) => <Typography key={`${item.product.id}-${index}`} variant="body2" sx={{ overflowWrap: "anywhere" }}>{getProductDisplayName(item.product, appLanguage)}: {item.quantity} {item.product.unit}</Typography>)}
      </> : <Alert severity="success">{copy.done}</Alert>}
    </Stack></DialogContent>
    <DialogActions sx={{ flexWrap: "wrap", gap: 1, p: 2 }}>
      <Button disabled={pending} onClick={onClose} sx={{ minHeight: 44 }}>{copy.close}</Button>
      {!confirmed && <Button startIcon={<Send size={17} />} variant="contained" disabled={!content || pending} aria-busy={pending} onClick={() => void submit()} sx={{ minHeight: 44 }}>{pending ? copy.saving : copy.submit}</Button>}
    </DialogActions>
  </>;
};
