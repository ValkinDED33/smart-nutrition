import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Chip, CircularProgress, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { RefreshCw, Send } from "lucide-react";
import { getAdminSupportTicket, getMySupportTicket, markSupportTicketRead, sendAdminSupportMessage,
  sendSupportMessage, updateSupportTicketStatus } from "@shared/api/support";
import type { AppLanguage } from "@shared/types/i18n";
import { type SupportStatus, type SupportThread } from "@shared/types/support";
import { getSupportCopy, supportDate, supportError } from "./supportCopy";

export const SupportThreadMessages = ({ thread, language }: { thread: SupportThread; language: AppLanguage }) => {
  const copy = getSupportCopy(language);
  return <Stack spacing={1.5} role="log" aria-live="polite" aria-label={thread.ticket.subject}
    sx={{ maxHeight: "45dvh", overflowY: "auto", overscrollBehavior: "contain", py: 1 }}>
    {thread.messages.map((message) => <Box key={message.id} sx={{ p: 1.5, borderRadius: 1,
      backgroundColor: message.authorType === "support" ? "var(--sn-accent-soft)" : "var(--sn-surface-muted)" }}>
      <Typography variant="caption" sx={{ fontWeight: 700 }}>
        {message.authorType === "support" ? copy.support : copy.you} · {supportDate(message.createdAt, language)}
      </Typography>
      <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.text}</Typography>
    </Box>)}
  </Stack>;
};

export const SupportTicketThread = ({ id, ownerId, language, admin = false, onChanged, onBusy }: {
  id: string; ownerId: string; language: AppLanguage; admin?: boolean; onChanged: () => void; onBusy: (busy: boolean) => void;
}) => {
  const copy = getSupportCopy(language);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const [message, setMessage] = useState(""), [submitted, setSubmitted] = useState(false);
  const [revision, setRevision] = useState(0);
  const requestId = useRef<string | null>(null);
  const actionController = useRef<AbortController | null>(null);
  const get = admin ? getAdminSupportTicket : getMySupportTicket;

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true); setError(null);
      try {
        const next = await get(id, undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (!admin && next.ticket.userId !== ownerId) throw new Error("Account changed");
        setThread(next);
        const sequence = next.messages.at(-1)?.sequence;
        if (sequence) {
          const read = await markSupportTicketRead(id, sequence, admin, controller.signal);
          if (!controller.signal.aborted) { setThread((current) => current ? { ...current, ticket: read.ticket } : current); onChanged(); }
        }
      } catch (failure) { if (!controller.signal.aborted) setError(supportError(failure, copy)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load();
    return () => controller.abort();
  }, [id, ownerId, admin, get, copy, revision, onChanged]);

  useEffect(() => () => actionController.current?.abort(), []);
  const action = async (work: (signal: AbortSignal) => Promise<unknown>, success: string, clearMessage = false) => {
    if (busy || loading) return;
    const controller = new AbortController(); actionController.current = controller;
    setBusy(true); onBusy(true); setError(null); setNotice(null);
    try {
      await work(controller.signal);
      if (controller.signal.aborted) return;
      if (clearMessage) { setMessage(""); requestId.current = null; setSubmitted(false); }
      setNotice(success); setRevision((value) => value + 1); onChanged();
    } catch (failure) { if (!controller.signal.aborted) setError(supportError(failure, copy)); }
    finally { if (!controller.signal.aborted) { setBusy(false); onBusy(false); } }
  };
  const invalidMessage = message.trim().length < 10 || message.trim().length > 4000;
  const send = () => {
    setSubmitted(true);
    if (invalidMessage) return;
    requestId.current ??= crypto.randomUUID();
    const sendMessage = admin ? sendAdminSupportMessage : sendSupportMessage;
    void action((signal) => sendMessage(id, message.trim(), requestId.current!, signal), copy.replySent, true);
  };
  // Older-page reads must not trigger a refresh that would discard the newly loaded page.
  const loadOlder = async () => {
    if (!thread?.nextBeforeSequence || loading || busy) return;
    const controller = new AbortController(); actionController.current = controller;
    setBusy(true); onBusy(true); setError(null);
    try {
      const previous = await get(id, thread.nextBeforeSequence, controller.signal);
      if (!controller.signal.aborted) setThread((current) => current ? { ...current,
        messages: [...previous.messages, ...current.messages], nextBeforeSequence: previous.nextBeforeSequence } : current);
    } catch (failure) { if (!controller.signal.aborted) setError(supportError(failure, copy)); }
    finally { if (!controller.signal.aborted) { setBusy(false); onBusy(false); } }
  };
  return <Stack spacing={2} sx={{ minWidth: 0 }}>
    {loading && <Stack role="status" direction="row" spacing={1}><CircularProgress size={18} /><Typography>{copy.loading}</Typography></Stack>}
    {error && <Alert severity="error">{error}</Alert>}
    {notice && <Alert severity="success" role="status">{notice}</Alert>}
    {thread && <>
      <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
        <Typography component="h3" sx={{ fontWeight: 700, overflowWrap: "anywhere", minWidth: 0 }}>{thread.ticket.subject}</Typography>
        <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={busy || loading}
          onClick={() => setRevision((value) => value + 1)} sx={{ width: 44, height: 44 }}><RefreshCw size={18} /></IconButton></span></Tooltip>
      </Stack>
      <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>{admin ? `#${thread.ticket.id} · ` : ""}{copy.categories[thread.ticket.category]}</Typography>
      <Chip label={copy.statuses[thread.ticket.status]} sx={{ alignSelf: "flex-start", maxWidth: "100%" }} />
      {admin && <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)", gap: 1,
        "& dt": { color: "text.secondary" }, "& dd": { m: 0, overflowWrap: "anywhere" } }}>
        {[[copy.userId, thread.ticket.userId], [copy.name, thread.ticket.userName], [copy.email, thread.ticket.userEmail],
          [copy.language, thread.ticket.language.toUpperCase()], [copy.created, supportDate(thread.ticket.createdAt, language)],
          [copy.source, thread.ticket.sourcePath], [copy.browser, thread.ticket.clientContext?.userAgent],
          [copy.platform, thread.ticket.clientContext?.platform], [copy.screen, thread.ticket.clientContext?.screen]].map(([label, value]) =>
          <Box key={label} sx={{ display: "contents" }}><dt>{label}</dt><dd>{value || "—"}</dd></Box>)}
      </Box>}
      {admin && <TextField select label={copy.status} value={thread.ticket.status} disabled={busy || loading}
        onChange={(event) => void action((signal) => updateSupportTicketStatus(id, event.target.value as SupportStatus, signal), copy.statusSaved)}>
        {Object.entries(copy.statuses).map(([status, label]) => <MenuItem key={status} value={status}>{label}</MenuItem>)}
      </TextField>}
      {thread.nextBeforeSequence && <Button disabled={busy || loading} onClick={() => void loadOlder()}>{copy.older}</Button>}
      <SupportThreadMessages thread={thread} language={language} />
      {thread.ticket.status === "closed" ? <Alert severity="info">{copy.closed}</Alert> : <Stack component="form" spacing={1.5}
        onSubmit={(event) => { event.preventDefault(); send(); }}>
        <TextField label={copy.reply} multiline minRows={3} maxRows={8} value={message} disabled={busy || loading}
          onChange={(event) => { setMessage(event.target.value); requestId.current = null; setNotice(null); }}
          error={submitted && invalidMessage} helperText={submitted && invalidMessage ? copy.messageError : `${message.trim().length}/4000`}
          slotProps={{ htmlInput: { maxLength: 4000 } }} />
        <Button type="submit" variant="contained" disabled={busy || loading} startIcon={busy ? <CircularProgress size={18} /> : <Send size={18} />}>
          {busy ? copy.sending : copy.send}
        </Button>
      </Stack>}
    </>}
    {!thread && !loading && <Button onClick={() => setRevision((value) => value + 1)} startIcon={<RefreshCw size={18} />}>{copy.refresh}</Button>}
  </Stack>;
};
