import { useEffect, useRef, useState } from "react";
import { Alert, Button, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, MenuItem, Stack,
  TextField, Tooltip, Typography, useMediaQuery, useTheme } from "@mui/material";
import { Send, X } from "lucide-react";
import { createSupportTicket } from "@shared/api/support";
import type { AppLanguage } from "@shared/types/i18n";
import { type SupportCategory, type SupportTicketDraft } from "@shared/types/support";
import { getSupportCopy, getSupportLanguage, supportError, validateSupportDraft } from "./supportCopy";
import { SupportTicketThread } from "./SupportTicketThread";

export const SupportForm = ({ draft, setDraft, language, submitted, busy, onSubmit }: {
  draft: SupportTicketDraft; setDraft: (draft: SupportTicketDraft) => void; language: AppLanguage;
  submitted: boolean; busy: boolean; onSubmit: () => void;
}) => {
  const copy = getSupportCopy(language), errors = validateSupportDraft(draft, copy);
  return <Stack component="form" spacing={2} noValidate onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
    <TextField select label={copy.category} value={draft.category} disabled={busy} error={submitted && Boolean(errors.category)}
      helperText={submitted && errors.category ? errors.category : undefined}
      onChange={(event) => setDraft({ ...draft, category: event.target.value as SupportCategory })}>
      {Object.entries(copy.categories).map(([category, label]) => <MenuItem key={category} value={category}>{label}</MenuItem>)}
    </TextField>
    <TextField label={copy.subject} value={draft.subject} disabled={busy} required
      onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
      error={submitted && Boolean(errors.subject)} helperText={submitted && errors.subject ? errors.subject : `${draft.subject.trim().length}/120`}
      slotProps={{ htmlInput: { maxLength: 120 } }} />
    <TextField label={copy.message} value={draft.message} disabled={busy} required multiline minRows={5} maxRows={12}
      onChange={(event) => setDraft({ ...draft, message: event.target.value })}
      error={submitted && Boolean(errors.message)} helperText={submitted && errors.message ? errors.message : `${draft.message.trim().length}/4000`}
      slotProps={{ htmlInput: { maxLength: 4000 } }} />
    <Button type="submit" variant="contained" disabled={busy} startIcon={busy ? <CircularProgress size={18} /> : <Send size={18} />}>
      {busy ? copy.sending : copy.send}
    </Button>
  </Stack>;
};

export const SupportDialog = ({ open, ticketId, ownerId, language, admin = false, onClose, onChanged }: {
  open: boolean; ticketId: string | null; ownerId: string; language: AppLanguage; admin?: boolean;
  onClose: () => void; onChanged: () => void;
}) => {
  const copy = getSupportCopy(language), theme = useTheme(), fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [draft, setDraft] = useState<SupportTicketDraft>({ category: "bug", subject: "", message: "" });
  const [submitted, setSubmitted] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null), [createdId, setCreatedId] = useState<string | null>(null);
  const requestId = useRef<string | null>(null), controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const submit = async () => {
    setSubmitted(true);
    const validation = validateSupportDraft(draft, copy);
    if (validation.category || validation.subject || validation.message || busy) return;
    requestId.current ??= crypto.randomUUID();
    const active = new AbortController(); controller.current = active;
    setBusy(true); setError(null);
    try {
      const result = await createSupportTicket({ ...draft, expectedUserId: ownerId, subject: draft.subject.trim(), message: draft.message.trim(),
        language: getSupportLanguage(language), sourcePath: window.location.pathname,
        clientContext: { userAgent: navigator.userAgent, platform: navigator.platform,
          screen: `${window.screen.width}x${window.screen.height}` }, clientRequestId: requestId.current }, active.signal);
      if (active.signal.aborted) return;
      if (result.ticket.userId !== ownerId) throw new Error("Account changed");
      setCreatedId(result.ticket.id); setDraft({ category: "bug", subject: "", message: "" });
      requestId.current = null; setSubmitted(false); onChanged();
    } catch (failure) { if (!active.signal.aborted) setError(supportError(failure, copy)); }
    finally { if (!active.signal.aborted) setBusy(false); }
  };
  const currentId = ticketId ?? createdId;
  return <Dialog open={open} fullWidth maxWidth="md" fullScreen={fullScreen} aria-labelledby="support-dialog-title"
    onClose={() => { if (!busy) onClose(); }} slotProps={{ paper: { sx: { borderRadius: fullScreen ? 0 : 1, maxHeight: "100dvh" } } }}>
    <DialogTitle id="support-dialog-title" component="div">
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <Typography component="h2" variant="h6" sx={{ overflowWrap: "anywhere" }}>{copy.title}</Typography>
        <Tooltip title={copy.close}><span><IconButton aria-label={copy.close} disabled={busy} onClick={onClose}
          sx={{ width: 44, height: 44 }}><X size={20} /></IconButton></span></Tooltip>
      </Stack>
    </DialogTitle>
    <DialogContent dividers sx={{ pb: "max(16px, env(safe-area-inset-bottom, 0px))" }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {createdId && !ticketId && <Alert severity="success" role="status" sx={{ mb: 2 }}>{copy.success}</Alert>}
      {currentId ? <SupportTicketThread key={currentId} id={currentId} ownerId={ownerId} language={language} admin={admin}
        onChanged={onChanged} onBusy={setBusy} /> : <SupportForm draft={draft} language={language} submitted={submitted} busy={busy}
          setDraft={(value) => { setDraft(value); requestId.current = null; }} onSubmit={() => void submit()} />}
    </DialogContent>
  </Dialog>;
};
