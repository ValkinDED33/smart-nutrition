import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, IconButton, MenuItem, Paper, Stack, TextField, Tooltip, Typography,
} from "@mui/material";
import { CheckCheck, ChevronDown, Eye, RefreshCw, X } from "lucide-react";
import { getCommunityReport, listContentReportsPage, reviewCommunityReport } from "../../shared/api/platform";
import type { CommunityReportDetail, ContentReportItem } from "../../shared/types/platform";
import type { AppLanguage } from "../../shared/types/i18n";

const copyByLanguage = {
  uk: { empty: "Скарг немає.", error: "Не вдалося завантажити дані. Спробуйте ще раз.",
    refresh: "Оновити", more: "Ще скарги", open: "Відкрита", reviewed: "Розглянута", dismissed: "Відхилена",
    view: "Розглянути скаргу", close: "Закрити", message: "Скарга на повідомлення", profile: "Скарга на профіль",
    unavailable: "Об’єкт більше недоступний.", note: "Підсумок розгляду", confirm: "Позначити розглянутою",
    dismiss: "Відхилити скаргу", reason: "Причина скарги", conflict: "Скаргу вже змінив інший модератор. Відкрийте її повторно.",
    restricted: "Розгляд доступний модератору.", independent: "Потрібне рішення іншого модератора.", saved: "Рішення збережено.", all: "Усі", status: "Статус", },
  pl: { empty: "Brak zgłoszeń.", error: "Nie udało się wczytać danych. Spróbuj ponownie.",
    refresh: "Odśwież", more: "Więcej zgłoszeń", open: "Otwarte", reviewed: "Rozpatrzone", dismissed: "Odrzucone",
    view: "Rozpatrz zgłoszenie", close: "Zamknij", message: "Zgłoszenie wiadomości", profile: "Zgłoszenie profilu",
    unavailable: "Obiekt nie jest już dostępny.", note: "Podsumowanie decyzji", confirm: "Oznacz jako rozpatrzone",
    dismiss: "Odrzuć zgłoszenie", reason: "Powód zgłoszenia", conflict: "Inny moderator zmienił zgłoszenie. Otwórz je ponownie.",
    restricted: "Rozpatrzenie jest dostępne moderatorowi.", independent: "Decyzję musi podjąć inny moderator.", saved: "Decyzja została zapisana.", all: "Wszystkie", status: "Status", },
  en: { empty: "No reports.", error: "Could not load the data. Please retry.",
    refresh: "Refresh", more: "More reports", open: "Open", reviewed: "Reviewed", dismissed: "Dismissed",
    view: "Review report", close: "Close", message: "Message report", profile: "Profile report",
    unavailable: "This object is no longer available.", note: "Review summary", confirm: "Mark reviewed",
    dismiss: "Dismiss report", reason: "Report reason", conflict: "Another moderator changed this report. Reopen it before continuing.",
    restricted: "A moderator can review this report.", independent: "Another moderator must decide this report.", saved: "Decision saved.", all: "All", status: "Status", },
};

export const AdminReportsPanel = ({ ownerId, language, onReviewed }: { ownerId: string; language: AppLanguage; onReviewed: () => void }) => {
  const copy = language === "pl" ? copyByLanguage.pl : language === "en" ? copyByLanguage.en : copyByLanguage.uk;
  const statusLabel = (value: string) => value === "reviewed" ? copy.reviewed : value === "dismissed" ? copy.dismissed : value === "all" ? copy.all : copy.open;
  const [reports, setReports] = useState<ContentReportItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [canReview, setCanReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<CommunityReportDetail | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [detailError, setDetailError] = useState<"conflict" | "error" | null>(null);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState("open");
  const requests = useRef(new Set<AbortController>());
  const inFlight = useRef(false);
  const selection = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const outstanding = requests.current;
    outstanding.add(controller);
    void listContentReportsPage(ownerId, "", controller.signal, status).then((page) => {
      if (controller.signal.aborted) return;
      setReports(page.items); setCursor(page.nextCommunityCursor); setCanReview(page.canReviewCommunity);
    }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { outstanding.delete(controller); if (!controller.signal.aborted) setLoading(false); });
    return () => { for (const item of outstanding) item.abort(); outstanding.clear(); };
  }, [ownerId, status]);

  const load = async (after = "") => {
    if (inFlight.current || loading) return;
    inFlight.current = true; setLoading(true); setError(false);
    const controller = new AbortController(); requests.current.add(controller);
    try {
      const page = await listContentReportsPage(ownerId, after, controller.signal, status);
      if (controller.signal.aborted) return;
      setReports((previous) => after ? [...new Map([...previous, ...page.items].map((report) => [report.id, report])).values()] : page.items);
      setCursor(page.nextCommunityCursor); setCanReview(page.canReviewCommunity);
    } catch { if (!controller.signal.aborted) setError(true); }
    finally { requests.current.delete(controller); inFlight.current = false; if (!controller.signal.aborted) setLoading(false); }
  };
  const close = () => { if (pending) return; selection.current += 1; setSelected(null); setDetail(null); setNote(""); };
  const inspect = async (id: string) => {
    const token = ++selection.current;
    setSelected(id); setDetail(null); setNote(""); setDetailError(null); setSaved(false);
    const controller = new AbortController(); requests.current.add(controller);
    try {
      const report = await getCommunityReport(id, ownerId, controller.signal);
      if (!controller.signal.aborted && selection.current === token) setDetail(report);
    } catch { if (!controller.signal.aborted && selection.current === token) setDetailError("error"); }
    finally { requests.current.delete(controller); }
  };
  const review = async (decision: "reviewed" | "dismissed") => {
    if (!detail || pending || inFlight.current || detail.status !== "open" || note.trim().length < 3) return;
    inFlight.current = true; setPending(true); setDetailError(null);
    const controller = new AbortController(); requests.current.add(controller);
    try {
      const confirmed = await reviewCommunityReport(detail.id, { expectedUserId: ownerId, decision, expectedStatus: "open", note: note.trim() }, controller.signal);
      if (controller.signal.aborted) return;
      setDetail(confirmed); setSaved(true);
      setReports((previous) => previous.map((report) => report.id === confirmed.id ? { ...report, status: confirmed.status } : report)
        .filter((report) => status === "all" || report.status === status));
      onReviewed();
    } catch (failure) {
      if (!controller.signal.aborted) setDetailError(failure instanceof Error && "code" in failure && failure.code === "REPORT_CONFLICT" ? "conflict" : "error");
    } finally { requests.current.delete(controller); inFlight.current = false; if (!controller.signal.aborted) setPending(false); }
  };

  return <Stack spacing={1.2}>
    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, alignItems: "center" }}>
      <TextField select size="small" label={copy.status} value={status} disabled={pending || loading} sx={{ minWidth: 160 }} onChange={(event) => {
        selection.current += 1; setSelected(null); setDetail(null); setReports([]); setCursor(null); setError(false); setLoading(true); setStatus(event.target.value);
      }}>
        {(["open", "reviewed", "dismissed", "all"] as const).map((value) => <MenuItem key={value} value={value}>{statusLabel(value)}</MenuItem>)}
      </TextField>
      <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={loading || pending} onClick={() => void load()}><RefreshCw size={18} /></IconButton></span></Tooltip>
    </Box>
    {error && <Alert severity="error">{copy.error}</Alert>}
    {loading && <CircularProgress size={24} aria-label={copy.refresh} />}
    {!loading && !error && reports.length === 0 && <Alert severity="info">{copy.empty}</Alert>}
    {reports.map((report) => <Paper key={report.id} variant="outlined" sx={{ p: 1.5, borderRadius: 1, minWidth: 0 }}>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap", gap: 0.5 }}>
          <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere", flex: 1 }}>
            {report.source === "community" ? report.targetType === "community_message" ? copy.message : copy.profile : `${report.targetType} · ${report.reporterName}`}
          </Typography>
          <Chip size="small" label={statusLabel(report.status)} color={report.status === "open" ? "warning" : "default"} />
        </Stack>
        {report.reason && <Typography sx={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{report.reason}</Typography>}
        <Typography variant="body2" color="text.secondary">{new Date(report.createdAt).toLocaleString(language)}</Typography>
        {report.source === "community" && (canReview
          ? <Button startIcon={<Eye size={16} />} onClick={() => void inspect(report.id)} sx={{ alignSelf: "flex-start" }}>{copy.view}</Button>
          : <Typography variant="body2" color="text.secondary">{copy.restricted}</Typography>)}
      </Stack>
    </Paper>)}
    {cursor && <Button startIcon={<ChevronDown size={16} />} disabled={loading || pending} onClick={() => void load(cursor)}>{copy.more}</Button>}
    <Dialog open={selected !== null} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Box component="span" sx={{ flex: 1 }}>{copy.view}</Box>
        <Tooltip title={copy.close}><span><IconButton aria-label={copy.close} onClick={close} disabled={pending}><X size={20} /></IconButton></span></Tooltip>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {detailError && <Alert severity="error">{detailError === "conflict" ? copy.conflict : copy.error}</Alert>}
          {!detail && !detailError && <CircularProgress size={24} aria-label={copy.view} />}
          {!detail && detailError && selected && <Button startIcon={<RefreshCw size={16} />} onClick={() => void inspect(selected)}>{copy.refresh}</Button>}
          {saved && <Alert severity="success">{copy.saved}</Alert>}
          {detail && <>
            <Chip label={statusLabel(detail.status)} sx={{ alignSelf: "flex-start" }} />
            <Typography variant="subtitle2">{copy.reason}</Typography>
            <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{detail.reason}</Typography>
            {detail.evidence ? <Box component="blockquote" sx={{ m: 0, p: 1.5, borderLeft: "3px solid", borderColor: "divider", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {detail.evidence.type === "message" ? detail.evidence.text : `${detail.evidence.displayName} @${detail.evidence.handle}`}
            </Box> : <Alert severity="info">{copy.unavailable}</Alert>}
            {detail.status === "open" && !detail.canDecide && <Alert severity="info">{copy.independent}</Alert>}
            {detail.status === "open" && detail.canDecide ? <TextField label={copy.note} value={note} onChange={(event) => setNote(event.target.value)} multiline minRows={2} disabled={pending} inputProps={{ maxLength: 500 }} />
              : <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{detail.reviewNote}</Typography>}
          </>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1, p: 2 }}>
        {detail?.status === "open" && detail.canDecide && <>
          <Button startIcon={<X size={16} />} disabled={pending || note.trim().length < 3 || detailError === "conflict"} onClick={() => void review("dismissed")}>{copy.dismiss}</Button>
          <Button startIcon={<CheckCheck size={16} />} variant="contained" disabled={pending || note.trim().length < 3 || detailError === "conflict"} onClick={() => void review("reviewed")}>{copy.confirm}</Button>
        </>}
        {detailError === "conflict" && selected && <Button startIcon={<RefreshCw size={16} />} onClick={() => void inspect(selected)}>{copy.refresh}</Button>}
      </DialogActions>
    </Dialog>
  </Stack>;
};
