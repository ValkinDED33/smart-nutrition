import { useCallback, useEffect, useState } from "react";
import { Alert, Box, Button, CircularProgress, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { RefreshCw, Search } from "lucide-react";
import { listAdminSupportTickets } from "@shared/api/support";
import type { AppLanguage } from "@shared/types/i18n";
import { type SupportCategory, type SupportListQuery,
  type SupportStatus, type SupportTicketPage } from "@shared/types/support";
import { getSupportCopy, supportError } from "./supportCopy";
import { SupportTicketList } from "./SupportTicketList";
import { SupportDialog } from "./SupportDialog";

export const AdminSupportPanel = ({ ownerId, language }: { ownerId: string; language: AppLanguage }) => {
  const copy = getSupportCopy(language);
  const [filters, setFilters] = useState({ status: "", category: "", search: "" });
  const [applied, setApplied] = useState<SupportListQuery>({}), [cursor, setCursor] = useState<string | undefined>();
  const [revision, setRevision] = useState(0), [page, setPage] = useState<SupportTicketPage | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const refresh = useCallback(() => { setCursor(undefined); setRevision((value) => value + 1); }, []);
  const counters = new Map(Object.entries(page?.counters ?? {}));
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true); setError(null);
      try {
        const next = await listAdminSupportTickets({ ...applied, cursor, limit: 20 }, controller.signal);
        if (!controller.signal.aborted) setPage((previous) => cursor && previous ? { ...next, items: [...previous.items, ...next.items] } : next);
      } catch (failure) { if (!controller.signal.aborted) setError(supportError(failure, copy)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load(); return () => controller.abort();
  }, [ownerId, applied, cursor, revision, copy]);
  return <Stack spacing={2} sx={{ minWidth: 0 }}>
    <Typography component="h2" variant="h6">{copy.admin}</Typography>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" }, gap: 2 }}>
      {Object.entries(copy.statuses).filter(([status]) => status !== "closed").map(([status, label]) => <Box key={status}>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{label}</Typography>
        <Typography sx={{ fontSize: 24, fontWeight: 700 }}>{counters.get(status) ?? "—"}</Typography>
      </Box>)}
    </Box>
    <Box component="form" onSubmit={(event) => { event.preventDefault(); setCursor(undefined); setApplied({
      status: filters.status as SupportStatus || undefined, category: filters.category as SupportCategory || undefined,
      search: filters.search.trim() || undefined }); }}
      sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", md: "180px 180px minmax(160px,1fr) auto" }, gap: 1.5 }}>
      <TextField select label={copy.status} value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
        <MenuItem value="">{copy.all}</MenuItem>{Object.entries(copy.statuses).map(([status, label]) => <MenuItem key={status} value={status}>{label}</MenuItem>)}
      </TextField>
      <TextField select label={copy.category} value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}>
        <MenuItem value="">{copy.all}</MenuItem>{Object.entries(copy.categories).map(([category, label]) => <MenuItem key={category} value={category}>{label}</MenuItem>)}
      </TextField>
      <TextField label={copy.search} value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })}
        slotProps={{ htmlInput: { maxLength: 120 } }} />
      <Button type="submit" variant="outlined" startIcon={<Search size={18} />} disabled={loading}>{copy.apply}</Button>
    </Box>
    <Button onClick={refresh} disabled={loading} startIcon={<RefreshCw size={18} />} sx={{ alignSelf: "flex-start" }}>{copy.refresh}</Button>
    {error && <Alert severity="error">{error}</Alert>}
    {loading && <Stack direction="row" spacing={1} role="status"><CircularProgress size={18} /><Typography>{copy.loading}</Typography></Stack>}
    {page && <SupportTicketList tickets={page.items} language={language} admin onOpen={setTicketId} />}
    {page?.nextCursor && <Button disabled={loading} onClick={() => setCursor(page.nextCursor ?? undefined)}>{copy.more}</Button>}
    {ticketId && <SupportDialog key={ticketId} open ticketId={ticketId} ownerId={ownerId} language={language} admin
      onChanged={refresh} onClose={() => setTicketId(null)} />}
  </Stack>;
};
