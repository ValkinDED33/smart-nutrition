import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import { BookmarkPlus, Check, ChevronDown, Pencil, RefreshCw, Search, Trash2, X } from "lucide-react";
import type { AppDispatch, RootState } from "@app/store";
import { useLanguage } from "@shared/language";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { catalogRecipesApi, PlatformApiError } from "@shared/api/platform";
import { catalogRecipeTotals, type CatalogRecipeItem, type CatalogRecipeCommand } from "../../../contracts/catalogRecipe.mjs";
import { getProductDisplayName } from "@domain/products/productDisplay";
import { saveMealTemplateToCloud } from "./mealCloudSync";
import { getCatalogRecipeCopy } from "./catalogRecipeCopy";

const RecipePublicationDialog = lazy(() => import("./RecipePublicationDialog").then((module) => ({ default: module.RecipePublicationDialog })));
type Mode = "public" | "own" | "moderation";
const RECIPE_QUERY_KEY = "catalog-recipes";
export const CatalogRecipesPanel = ({ moderation = false }: { moderation?: boolean }) => {
  const [owner] = useState(captureRemoteStateOwner); const client = useQueryClient();
  const { appLanguage } = useLanguage(); const copy = getCatalogRecipeCopy(appLanguage);
  const [mode, setMode] = useState<Mode>(moderation ? "moderation" : "public");
  const [input, setInput] = useState(""), [search, setSearch] = useState("");
  const recipes = useInfiniteQuery({ queryKey: [RECIPE_QUERY_KEY, owner.ownerUserId, owner.epoch, mode, search], initialPageParam: "",
    queryFn: ({ pageParam, signal }) => catalogRecipesApi.list(mode, owner, search, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined, enabled: Boolean(owner.ownerUserId) && owner.isCurrent(), retry: false, staleTime: 0 });
  if (!owner.isCurrent()) return null;
  const items = recipes.isError ? [] : [...new Map((recipes.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [item.id, item])).values()];
  return <Box sx={{ minWidth: 0 }} data-catalog-recipes={mode}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1, gap: 1 }}>
      {moderation ? <Typography component="h2" variant="h6">{copy.moderation}</Typography> :
        <Tabs value={mode} onChange={(_, next: Mode) => { setMode(next); setSearch(""); setInput(""); }} variant="fullWidth" aria-label={copy.shared} sx={{ minWidth: 0, flex: 1, "& .MuiTab-root": { minHeight: 44, minWidth: 0, px: 1, whiteSpace: "normal", overflowWrap: "anywhere", textTransform: "none" } }}>
          <Tab value="public" label={copy.shared} /><Tab value="own" label={copy.own} />
        </Tabs>}
      <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={recipes.isFetching} onClick={() => void client.invalidateQueries({ queryKey: [RECIPE_QUERY_KEY, owner.ownerUserId, owner.epoch] })} sx={{ width: 44, height: 44 }}><RefreshCw size={19} /></IconButton></span></Tooltip>
    </Stack>
    {mode === "public" && <Box component="form" onSubmit={(event) => { event.preventDefault(); setSearch(input.trim()); }} sx={{ display: "flex", gap: 1, mb: 2 }}>
      <TextField size="small" fullWidth label={copy.search} value={input} onChange={(event) => setInput(event.target.value)} slotProps={{ htmlInput: { maxLength: 160 } }} />
      <Tooltip title={copy.search}><IconButton type="submit" aria-label={copy.search} sx={{ width: 44, height: 44 }}><Search size={20} /></IconButton></Tooltip>
    </Box>}
    {recipes.isPending && <Typography role="status">{copy.loading}</Typography>}
    {recipes.isError && <Alert severity="error" action={<Button onClick={() => void recipes.refetch()}>{copy.retry}</Button>}>{copy.error}</Alert>}
    {recipes.isSuccess && !items.length && <Typography color="text.secondary" sx={{ py: 3 }}>{copy.empty}</Typography>}
    <Stack spacing={1.5}>{items.map((item) => <CatalogRecipeCard key={`${mode}:${item.id}:${item.version}`} item={item} mode={mode} />)}</Stack>
    {recipes.hasNextPage && <Button startIcon={<ChevronDown size={18} />} disabled={recipes.isFetchingNextPage} onClick={() => void recipes.fetchNextPage()} sx={{ minHeight: 44, mt: 1 }}>{copy.more}</Button>}
  </Box>;
};

const CatalogRecipeCard = ({ item, mode }: { item: CatalogRecipeItem; mode: Mode }) => {
  const [owner] = useState(captureRemoteStateOwner); const busy = useRef(false), mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { appLanguage } = useLanguage(); const copy = getCatalogRecipeCopy(appLanguage); const client = useQueryClient();
  const dispatch = useDispatch<AppDispatch>(), meal = useSelector((state: RootState) => state.meal);
  const [reason, setReason] = useState(""), [pending, setPending] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<"failed" | "conflict" | null>(null), [editing, setEditing] = useState(false), [withdrawing, setWithdrawing] = useState(false);
  const retry = useRef<{ key: string; command: CatalogRecipeCommand } | null>(null);
  const template = meal.templates.find((entry) => entry.id === item.sourceTemplateId);
  // SQL template IDs are global, so personal copies must include their owner.
  const cloneId = `recipe-copy:${owner.ownerUserId}:${item.id}:${item.version}`;
  const saved = meal.templates.some((entry) => entry.id === cloneId);
  const current = () => mounted.current && Boolean(owner.ownerUserId) && owner.isCurrent();
  const mutate = async (operation: "approve" | "reject" | "withdraw") => {
    if (!current() || busy.current) return;
    const key = JSON.stringify({ operation, reason, version: item.version });
    if (retry.current?.key !== key) retry.current = { key, command: { operation, expectedVersion: item.version, requestId: globalThis.crypto.randomUUID(), ...(operation === "reject" ? { reason } : {}) } };
    busy.current = true; setPending(true); setError(null);
    try {
      await catalogRecipesApi.mutate(owner, retry.current.command, item.id);
      if (!current()) return; setWithdrawing(false); setConfirmed(true); retry.current = null;
      await client.invalidateQueries({ queryKey: [RECIPE_QUERY_KEY, owner.ownerUserId, owner.epoch] });
    } catch (failure) { if (current()) setError(failure instanceof PlatformApiError && failure.code === "STATE_CONFLICT" ? "conflict" : "failed"); }
    finally { busy.current = false; if (current()) setPending(false); }
  };
  const save = async () => {
    if (!current() || busy.current || saved) return; busy.current = true; setPending(true); setError(null);
    try {
      await saveMealTemplateToCloud(dispatch, meal, { id: cloneId, name: item.content.title, mealType: item.content.mealType, items: item.content.items, createdAt: item.publishedAt ?? item.updatedAt });
      if (current()) setConfirmed(true);
    } catch { if (current()) setError("failed"); }
    finally { busy.current = false; if (current()) setPending(false); }
  };
  if (!owner.isCurrent()) return null;
  const total = catalogRecipeTotals(item.content);
  return <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1, minWidth: 0 }}>
    <Stack spacing={1}>
      <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{item.content.title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{item.content.description}</Typography>
      <Typography variant="caption" color="text.secondary">{Math.round(total.calories)} kcal · {copy.ingredientCount}: {item.content.items.length}</Typography>
      {mode !== "public" && <Typography variant="body2">{item.status === "pending" ? copy.pending : item.status === "approved" ? copy.approved : item.status === "rejected" ? copy.rejected : copy.withdrawn}</Typography>}
      {item.reason && <Alert severity="warning">{item.reason}</Alert>}
      {item.hasPublishedVersion && item.status !== "approved" && <Typography variant="body2" color="text.secondary">{copy.older}</Typography>}
      <Accordion disableGutters elevation={0} sx={{ bgcolor: "transparent", "&:before": { display: "none" } }}>
        <AccordionSummary expandIcon={<ChevronDown size={18} />} sx={{ px: 0, minHeight: 44 }}><Typography variant="body2">{copy.detail}</Typography></AccordionSummary>
        <AccordionDetails sx={{ px: 0 }}><Stack spacing={1}>
          {item.content.items.map((entry, index) => <Typography key={`${entry.product.id}-${index}`} variant="body2" sx={{ overflowWrap: "anywhere" }}>{getProductDisplayName(entry.product, appLanguage)}: {entry.quantity} {entry.product.unit}</Typography>)}
          <Box component="ol" sx={{ pl: 2.5, m: 0 }}>{item.content.steps.map((step, index) => <Typography component="li" key={index} variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{step}</Typography>)}</Box>
        </Stack></AccordionDetails>
      </Accordion>
      {error && <Alert severity="error">{error === "conflict" ? copy.conflict : copy.error}</Alert>}
      {confirmed && <Alert severity="success">{copy.done}</Alert>}
      {mode === "public" ? <Button startIcon={<BookmarkPlus size={18} />} disabled={pending || saved || confirmed} variant="outlined" onClick={() => void save()} sx={{ minHeight: 44 }}>{saved || confirmed ? copy.saved : copy.save}</Button> : mode === "own" ?
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {template && <Button startIcon={<Pencil size={17} />} disabled={pending} onClick={() => setEditing(true)} sx={{ minHeight: 44 }}>{copy.edit}</Button>}
          {item.status !== "withdrawn" && <Button color="error" startIcon={<Trash2 size={17} />} disabled={pending} onClick={() => setWithdrawing(true)} sx={{ minHeight: 44 }}>{copy.withdraw}</Button>}
        </Stack> : <>
          <TextField label={copy.reason} value={reason} onChange={(event) => setReason(event.target.value)} multiline size="small" disabled={pending || confirmed} slotProps={{ htmlInput: { maxLength: 500 } }} />
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button startIcon={<Check size={18} />} variant="contained" disabled={pending || confirmed || error === "conflict"} onClick={() => void mutate("approve")} sx={{ minHeight: 44 }}>{copy.approve}</Button>
            <Button startIcon={<X size={18} />} color="error" disabled={pending || confirmed || error === "conflict" || reason.trim().length < 3} onClick={() => void mutate("reject")} sx={{ minHeight: 44 }}>{copy.reject}</Button>
          </Stack>
        </>}
    </Stack>
    {editing && template && <Suspense fallback={<Typography role="status">{copy.loading}</Typography>}><RecipePublicationDialog template={template} onClose={() => setEditing(false)} /></Suspense>}
    <Dialog open={withdrawing} onClose={() => { if (!pending) setWithdrawing(false); }} aria-labelledby={`withdraw-${item.id}`}>
      <DialogTitle id={`withdraw-${item.id}`}>{copy.withdraw}</DialogTitle><DialogContent>{copy.withdrawBody}</DialogContent>
      <DialogActions><Button disabled={pending} onClick={() => setWithdrawing(false)} sx={{ minHeight: 44 }}>{copy.cancel}</Button><Button color="error" disabled={pending || error === "conflict"} onClick={() => void mutate("withdraw")} sx={{ minHeight: 44 }}>{copy.withdraw}</Button></DialogActions>
    </Dialog>
  </Paper>;
};
