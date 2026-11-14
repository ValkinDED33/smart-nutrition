import { useCallback, useEffect, useState } from "react";
import { Alert, Button, CircularProgress, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { Headset, RefreshCw } from "lucide-react";
import { listMySupportTickets } from "@shared/api/support";
import type { AppLanguage } from "@shared/types/i18n";
import type { SupportTicketPage } from "@shared/types/support";
import { getSupportCopy, supportError } from "./supportCopy";
import { SupportDialog } from "./SupportDialog";
import { SupportTicketList } from "./SupportTicketList";

export const SupportCard = ({ ownerId, language }: { ownerId: string; language: AppLanguage }) => {
  const copy = getSupportCopy(language);
  const [page, setPage] = useState<SupportTicketPage | null>(null), [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null), [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState<string | undefined>(), [open, setOpen] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null), [dialogVersion, setDialogVersion] = useState(0);
  const refresh = useCallback(() => { setCursor(undefined); setRevision((value) => value + 1); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true); setError(null);
      try {
        const result = await listMySupportTickets({ limit: 3, cursor }, controller.signal);
        if (controller.signal.aborted) return;
        if (result.items.some((ticket) => ticket.userId !== ownerId)) throw new Error("Account changed");
        setPage((previous) => cursor && previous ? { ...result, items: [...previous.items, ...result.items] } : result);
      } catch (failure) { if (!controller.signal.aborted) setError(supportError(failure, copy)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load(); return () => controller.abort();
  }, [ownerId, copy, cursor, revision]);
  const openTicket = (id: string | null) => { setTicketId(id); setDialogVersion((value) => value + 1); setOpen(true); };
  return <Stack component="section" id="support" aria-labelledby="support-title" spacing={2}
    sx={{ py: 2, borderBlock: "1px solid var(--sn-border-soft)", minWidth: 0 }}>
    <Stack direction="row" alignItems="center" spacing={1} justifyContent="space-between">
      <Typography id="support-title" component="h2" variant="h6" sx={{ fontWeight: 700 }}>{copy.title}</Typography>
      <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} onClick={refresh} disabled={loading}
        sx={{ width: 44, height: 44 }}><RefreshCw size={18} /></IconButton></span></Tooltip>
    </Stack>
    <Typography color="text.secondary">{copy.intro}</Typography>
    <Button variant="outlined" startIcon={<Headset size={18} />} onClick={() => openTicket(null)} sx={{ alignSelf: "flex-start", minHeight: 44 }}>{copy.write}</Button>
    <Typography component="h3" sx={{ fontWeight: 700 }}>{copy.mine}</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {loading && <Stack direction="row" spacing={1} role="status"><CircularProgress size={18} /><Typography>{copy.loading}</Typography></Stack>}
    {page && <SupportTicketList tickets={page.items} language={language} onOpen={openTicket} />}
    {page?.nextCursor && <Button disabled={loading} onClick={() => setCursor(page.nextCursor ?? undefined)}>{copy.more}</Button>}
    {open && <SupportDialog key={dialogVersion} open ticketId={ticketId} ownerId={ownerId} language={language} onClose={() => setOpen(false)} onChanged={refresh} />}
  </Stack>;
};
