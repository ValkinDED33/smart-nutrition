import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { Alert, Button, CircularProgress, IconButton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { Check, Pencil, X } from "lucide-react";
import type { AppDispatch, RootState } from "@app/store";
import { AuthApiError, updateAccountName } from "@shared/api/auth";
import { useLanguage } from "@shared/language";
import { setUser } from "@features/auth/authSlice";

const nameCopy = {
  uk: { title: "Ім'я акаунта", edit: "Змінити ім'я", save: "Зберегти", cancel: "Скасувати", saved: "Ім'я збережено.",
    invalid: "Вкажіть ім'я від 2 до 80 символів.", taken: "Це ім'я вже використовується.", failed: "Не вдалося зберегти ім'я. Спробуйте ще раз." },
  pl: { title: "Nazwa konta", edit: "Zmień nazwę", save: "Zapisz", cancel: "Anuluj", saved: "Nazwa została zapisana.",
    invalid: "Podaj nazwę od 2 do 80 znaków.", taken: "Ta nazwa jest już zajęta.", failed: "Nie udało się zapisać nazwy. Spróbuj ponownie." },
  en: { title: "Account name", edit: "Edit name", save: "Save", cancel: "Cancel", saved: "Name saved.",
    invalid: "Enter a name between 2 and 80 characters.", taken: "This name is already used.", failed: "Could not save the name. Try again." },
};

export const AccountNameSetting = () => {
  const { appLanguage } = useLanguage();
  const copy = appLanguage === "pl" ? nameCopy.pl : appLanguage === "en" ? nameCopy.en : nameCopy.uk;
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch<AppDispatch>(), store = useStore<RootState>();
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const controller = useRef<AbortController | null>(null), pending = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null), wasEditing = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  if (!user) return null;

  const cancel = () => { if (!pending.current) { setEditing(false); setError(null); } };
  const save = async () => {
    if (pending.current) return;
    const name = draft.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) { setError(copy.invalid); return; }
    if (name === user.name) { cancel(); return; }
    const active = new AbortController(); controller.current = active; pending.current = true;
    setBusy(true); setError(null); setSaved(false);
    try {
      const confirmed = await updateAccountName(name, user.id, active.signal);
      if (active.signal.aborted || store.getState().auth.user?.id !== user.id) return;
      dispatch(setUser(confirmed)); setEditing(false); setSaved(true);
    } catch (failure) {
      if (!active.signal.aborted) setError(failure instanceof AuthApiError && failure.code === "NAME_IN_USE" ? copy.taken : copy.failed);
    } finally { pending.current = false; if (!active.signal.aborted) setBusy(false); }
  };

  return <Stack component="section" aria-label={copy.title} spacing={1} sx={{ minWidth: 0 }}>
    {editing ? <Stack component="form" spacing={1} onSubmit={(event) => { event.preventDefault(); void save(); }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); cancel(); } }}>
      <TextField label={copy.title} autoFocus autoComplete="nickname" value={draft} disabled={busy}
        onChange={(event) => setDraft(event.target.value)} error={Boolean(error)}
        helperText={error ?? `${draft.trim().length}/80`} slotProps={{ htmlInput: { maxLength: 80 } }} />
      <Stack direction="row" spacing={1}>
        <Button type="submit" variant="contained" disabled={busy} sx={{ minHeight: 44 }}
          startIcon={busy ? <CircularProgress size={18} /> : <Check size={18} />}>{copy.save}</Button>
        <Button type="button" disabled={busy} onClick={cancel} startIcon={<X size={18} />} sx={{ minHeight: 44 }}>{copy.cancel}</Button>
      </Stack>
    </Stack> : <Stack direction="row" alignItems="center" spacing={1}>
      <Stack sx={{ minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary">{copy.title}</Typography>
        <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{user.name}</Typography>
      </Stack>
      <Tooltip title={copy.edit}><IconButton ref={editButton} aria-label={copy.edit} onClick={() => {
        setDraft(user.name); setEditing(true); setError(null); setSaved(false);
      }} sx={{ width: 44, height: 44, flexShrink: 0 }}><Pencil size={18} /></IconButton></Tooltip>
    </Stack>}
    {saved && <Alert severity="success" role="status">{copy.saved}</Alert>}
  </Stack>;
};
