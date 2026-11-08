import { useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import { Pencil, RefreshCw, Trash2 } from "lucide-react";
import type { RootState } from "@app/store";
import type { AssistantMemoryPatch, AssistantMemoryView, SavedAssistantMemory } from "@domain/assistant/types";
import { AssistantApiError, fetchAssistantMemory, forgetAssistantMemory, saveAssistantMemory } from "@shared/api/assistant";
import { useLanguage } from "@shared/language";
import { formatAssistantMemoryToken } from "@core/assistant/personalizationPlan";

const labels = {
  uk: { title: "Пам’ять помічника", profile: "Збережений профіль", learned: "Збережені факти", enabled: "Використовувати пам’ять", editProfile: "Змінити відповіді", edit: "Редагувати пам’ять", forget: "Забути збережені факти", refresh: "Оновити", empty: "Немає записів", goals: "Цілі", struggles: "Що враховувати", habits: "Звички", support: "Як підтримувати", favorites: "Улюблені продукти", save: "Зберегти", cancel: "Скасувати", failed: "Не вдалося зберегти пам’ять. Спробуйте ще раз.", loadFailed: "Не вдалося завантажити пам’ять.", conflict: "Пам’ять змінилася. Перегляньте оновлені записи перед повторним редагуванням.", cleared: "Збережені факти очищено. Нові факти не зберігаються, доки ви знову не ввімкнете пам’ять.", confirm: "Очистити пам’ять?", consequence: "Збережені факти буде видалено, а автоматичне запам’ятовування вимкнено. Відповіді профілю та історія чату залишаться окремо.", saved: "Пам’ять збережено", loading: "Завантаження", limit: "До 16 записів по 500 символів", direct: "Пряма підтримка", gentle: "М’яка підтримка", energetic: "Енергійна підтримка" },
  pl: { title: "Pamięć asystenta", profile: "Zapisany profil", learned: "Zapamiętane fakty", enabled: "Używaj pamięci asystenta", editProfile: "Zmień odpowiedzi", edit: "Edytuj pamięć", forget: "Zapomnij zapisane fakty", refresh: "Odśwież", empty: "Brak wpisów", goals: "Cele", struggles: "Co uwzględniać", habits: "Nawyki", support: "Jak wspierać", favorites: "Ulubione produkty", save: "Zapisz", cancel: "Anuluj", failed: "Nie udało się zapisać pamięci. Spróbuj ponownie.", loadFailed: "Nie udało się wczytać pamięci.", conflict: "Pamięć się zmieniła. Sprawdź aktualne wpisy przed ponowną edycją.", cleared: "Zapisane fakty usunięto. Nowe fakty nie są zapamiętywane, dopóki ponownie nie włączysz pamięci.", confirm: "Wyczyścić pamięć?", consequence: "Zapisane fakty zostaną usunięte, a automatyczne zapamiętywanie wyłączone. Odpowiedzi profilu i historia czatu pozostaną osobno.", saved: "Pamięć zapisana", loading: "Ładowanie", limit: "Do 16 wpisów po 500 znaków", direct: "Bezpośrednie wsparcie", gentle: "Łagodne wsparcie", energetic: "Energiczne wsparcie" },
  en: { title: "Assistant memory", profile: "Saved profile", learned: "Remembered facts", enabled: "Use assistant memory", editProfile: "Change answers", edit: "Edit memory", forget: "Forget remembered facts", refresh: "Refresh", empty: "No entries", goals: "Goals", struggles: "What to account for", habits: "Habits", support: "How to support you", favorites: "Favorite foods", save: "Save", cancel: "Cancel", failed: "Could not save memory. Please try again.", loadFailed: "Could not load memory.", conflict: "Memory changed. Review the current entries before editing again.", cleared: "Remembered facts were cleared. New facts will not be stored until you enable memory again.", confirm: "Clear memory?", consequence: "Remembered facts will be deleted and automatic memory disabled. Profile answers and chat history will remain separate.", saved: "Memory saved", loading: "Loading", limit: "Up to 16 entries of 500 characters", direct: "Direct support", gentle: "Gentle support", energetic: "Energetic support" },
} as const;
type MemoryCopy = (typeof labels)[keyof typeof labels];
const entries = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);
const failure = (error: unknown, copy: MemoryCopy) => error instanceof AssistantApiError && error.status === 409 ? copy.conflict : copy.failed;

const MemoryEditor = ({ memory, copy, onClose, onSaved }: { memory: SavedAssistantMemory; copy: MemoryCopy; onClose: () => void; onSaved: (memory: SavedAssistantMemory) => void }) => {
  const [goals, setGoals] = useState(memory.goals.join("\n"));
  const [struggles, setStruggles] = useState(memory.struggles.join("\n"));
  const [habits, setHabits] = useState(memory.habits.join("\n"));
  const [support, setSupport] = useState(memory.motivationTriggers.join("\n"));
  const [favorites, setFavorites] = useState(memory.favoriteFoods.join("\n"));
  const save = useMutation({ mutationFn: saveAssistantMemory, onSuccess: (memory) => onSaved(memory) });
  const fields = [{ label: copy.goals, value: goals, setValue: setGoals }, { label: copy.struggles, value: struggles, setValue: setStruggles }, { label: copy.habits, value: habits, setValue: setHabits }, { label: copy.support, value: support, setValue: setSupport }, { label: copy.favorites, value: favorites, setValue: setFavorites }];
  const invalid = (value: string) => entries(value).length > 16 || entries(value).some((item) => item.length > 500);
  return <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
    <DialogTitle>{copy.edit}</DialogTitle>
    <form onSubmit={(event) => { event.preventDefault(); save.mutate({ revision: memory.revision, expectedUserId: memory.userId, goals: entries(goals), struggles: entries(struggles), habits: entries(habits), motivationTriggers: entries(support), favoriteFoods: entries(favorites) }); }}>
      <DialogContent><Stack spacing={2}>
        {save.isError && <Alert severity="error">{failure(save.error, copy)}</Alert>}
        {fields.map((field) => <TextField key={field.label} fullWidth multiline minRows={2} maxRows={5} label={field.label} value={field.value} onChange={(event) => field.setValue(event.target.value)} disabled={save.isPending} error={invalid(field.value)} helperText={invalid(field.value) ? copy.limit : undefined} slotProps={{ htmlInput: { maxLength: 8200 } }} />)}
      </Stack></DialogContent>
      <DialogActions><Button onClick={onClose} disabled={save.isPending}>{copy.cancel}</Button><Button type="submit" disabled={save.isPending || fields.some((field) => invalid(field.value))}>{copy.save}</Button></DialogActions>
    </form>
  </Dialog>;
};

export const AssistantMemoryPanel = () => {
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  return userId ? <UserMemoryPanel key={userId} userId={userId} /> : null;
};

const UserMemoryPanel = ({ userId }: { userId: string }) => {
  const { appLanguage } = useLanguage();
  const copy = labels[appLanguage === "en" || appLanguage === "pl" ? appLanguage : "uk"];
  const queryKey = ["assistant-memory", userId], client = useQueryClient();
  const memoryQuery = useQuery({ queryKey, queryFn: ({ signal }) => fetchAssistantMemory(signal, userId), gcTime: 0, retry: false });
  const [editing, setEditing] = useState<SavedAssistantMemory | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const [notice, setNotice] = useState<"saved" | "forgotten" | null>(null);
  const accept = (memory: SavedAssistantMemory, kind: "saved" | "forgotten" = "saved") => {
    client.setQueryData<AssistantMemoryView>(queryKey, (previous) => previous ? { ...previous, memory } : previous);
    setEditing(null); setConfirmForget(false); setNotice(kind);
    void client.invalidateQueries({ queryKey });
  };
  const change = useMutation({ mutationFn: (patch: AssistantMemoryPatch) => saveAssistantMemory(patch), onSuccess: (memory) => accept(memory) });
  const forget = useMutation({ mutationFn: (revision: number) => forgetAssistantMemory(revision, userId), onSuccess: (memory) => accept(memory, "forgotten") });
  const busy = change.isPending || forget.isPending;
  const memory = memoryQuery.data?.memory, profile = memoryQuery.data?.profileContext;
  const values = (items: string[]) => items.length ? <Stack direction="row" gap={0.75} flexWrap="wrap">{items.map((item) => <Chip key={item} label={formatAssistantMemoryToken(item, appLanguage)} variant="outlined" sx={{ maxWidth: "100%", height: "auto", minHeight: 28, borderRadius: 1, "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", py: 0.5 } }} />)}</Stack> : <Typography color="text.secondary">{copy.empty}</Typography>;
  return <Stack spacing={2} data-assistant-memory-canonical="true">
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
      <Typography component="h2" variant="h6" fontWeight={700}>{copy.title}</Typography>
      <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={memoryQuery.isFetching || busy} onClick={() => void memoryQuery.refetch()}><RefreshCw size={19} /></IconButton></span></Tooltip>
    </Stack>
    {memoryQuery.isPending && <Typography role="status">{copy.loading}</Typography>}
    {memoryQuery.isError && <Alert severity="error">{copy.loadFailed}</Alert>}
    {(change.isError || forget.isError) && <Alert severity="error">{failure(change.error ?? forget.error, copy)}</Alert>}
    {notice && <Alert severity="success" onClose={() => setNotice(null)}>{notice === "forgotten" ? copy.cleared : copy.saved}</Alert>}
    {profile && <Box sx={{ borderBottom: "1px solid var(--sn-border-soft)", pb: 2 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} sx={{ mb: 1 }}><Typography fontWeight={700}>{copy.profile}</Typography><Button component={Link} to="/profile#motivation">{copy.editProfile}</Button></Stack>
      <Stack spacing={1.5}><Box><Typography variant="body2" sx={{ mb: 0.5 }}>{copy.goals}</Typography>{values(profile.goals)}</Box>
        <Box><Typography variant="body2" sx={{ mb: 0.5 }}>{copy.struggles}</Typography>{values(profile.struggles)}</Box>
        <Box><Typography variant="body2" sx={{ mb: 0.5 }}>{copy.support}</Typography>{values(profile.supportStyles)}</Box></Stack>
    </Box>}
    {memory && <>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
        <Typography fontWeight={700}>{copy.learned}</Typography>
        <Stack direction="row"><Tooltip title={copy.edit}><span><IconButton aria-label={copy.edit} disabled={busy} onClick={() => { setNotice(null); setEditing(memory); }}><Pencil size={18} /></IconButton></span></Tooltip>
          <Tooltip title={copy.forget}><span><IconButton aria-label={copy.forget} disabled={busy} onClick={() => { forget.reset(); setConfirmForget(true); }}><Trash2 size={18} /></IconButton></span></Tooltip></Stack>
      </Stack>
      <FormControlLabel control={<Switch checked={memory.enabled} disabled={busy} onChange={(_, enabled) => change.mutate({ revision: memory.revision, expectedUserId: userId, enabled })} />} label={copy.enabled} />
      {![memory.goals, memory.struggles, memory.habits, memory.motivationTriggers, memory.favoriteFoods].some((items) => items.length) && <Typography color="text.secondary">{copy.empty}</Typography>}
      {[{ title: copy.goals, items: memory.goals }, { title: copy.struggles, items: memory.struggles }, { title: copy.habits, items: memory.habits }, { title: copy.support, items: memory.motivationTriggers }, { title: copy.favorites, items: memory.favoriteFoods }].filter((group) => group.items.length).map((group) => <Box component="details" key={group.title} open={group.items.length <= 3}>
        <Typography component="summary" variant="body2" fontWeight={600} sx={{ mb: 0.75, cursor: "pointer" }}>{group.title} · {group.items.length}</Typography>{values(group.items)}</Box>)}
    </>}
    {editing && <MemoryEditor memory={editing} copy={copy} onClose={() => setEditing(null)} onSaved={accept} />}
    {confirmForget && memory && <Dialog open onClose={forget.isPending ? undefined : () => setConfirmForget(false)} maxWidth="xs" fullWidth>
      <DialogTitle>{copy.confirm}</DialogTitle><DialogContent><Typography>{copy.consequence}</Typography>{forget.isError && <Alert severity="error" sx={{ mt: 2 }}>{failure(forget.error, copy)}</Alert>}</DialogContent>
      <DialogActions><Button disabled={forget.isPending} onClick={() => setConfirmForget(false)}>{copy.cancel}</Button><Button disabled={forget.isPending} color="error" onClick={() => forget.mutate(memory.revision)}>{copy.forget}</Button></DialogActions>
    </Dialog>}
  </Stack>;
};
