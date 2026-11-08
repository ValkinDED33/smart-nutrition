import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { ChevronDown, Download } from "lucide-react";
import { communityApi } from "@shared/api/community";
import { communityErrorCopy, type CommunityDirectCopy } from "./communityDirectCopy";
import { communityArchiveRows, type CommunityArchiveKind } from "./communityDirectModel";

export const CommunityArchiveDialog = ({ userId, copy, onClose }: {
  userId: string; copy: CommunityDirectCopy; onClose: () => void;
}) => {
  const [limit, setLimit] = useState(20);
  const [category, setCategory] = useState("all");
  const [downloadFailed, setDownloadFailed] = useState(false);
  const archive = useQuery({ queryKey: ["community", userId, "archive"], queryFn: ({ signal }) => communityApi.archive(userId, signal), gcTime: 0, retry: false });
  const allRows = communityArchiveRows(archive.data);
  const rows = allRows.filter((row) => category === "all" || row.kind === category);
  const categoryLabel = (kind: CommunityArchiveKind | "all") => {
    switch (kind) {
      case "messages": return copy.archiveMessages;
      case "contacts": return copy.archiveContacts;
      case "posts": return copy.archivePosts;
      case "comments": return copy.archiveComments;
      case "progress": return copy.archiveProgress;
      case "reports": return copy.archiveReports;
      default: return copy.archiveAll;
    }
  };
  const download = () => {
    if (!archive.isSuccess || !archive.data) return;
    setDownloadFailed(false);
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([JSON.stringify({ userId, exportedAt: new Date().toISOString(), archive: archive.data }, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = "smart-nutrition-community-archive.json";
      document.body.appendChild(link); link.click(); link.remove();
    } catch { setDownloadFailed(true); }
    finally { if (url) URL.revokeObjectURL(url); }
  };
  return <Dialog open onClose={onClose} fullWidth maxWidth="sm">
    <DialogTitle><Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
      <Typography component="span" sx={{ fontWeight: 700 }}>{copy.archive}</Typography>
      <Tooltip title={copy.archiveDownload}><span><IconButton aria-label={copy.archiveDownload} disabled={!archive.isSuccess || !archive.data} onClick={download}><Download size={18} /></IconButton></span></Tooltip>
    </Stack></DialogTitle>
    <DialogContent dividers>
      <Alert severity="info" sx={{ mb: 2 }}>{copy.archiveNotice}</Alert>
      {downloadFailed && <Alert severity="error">{copy.saveFailed}</Alert>}
      {archive.isPending && <Typography role="status">{copy.loading}</Typography>}
      {archive.isError && <Alert severity="error" action={<Button onClick={() => void archive.refetch()}>{copy.retry}</Button>}>{communityErrorCopy(archive.error, copy)}</Alert>}
      {archive.isSuccess && allRows.length > 0 && <TextField fullWidth select size="small" label={copy.archiveCategory} value={category} sx={{ mb: 1 }} onChange={(event) => { setCategory(event.target.value); setLimit(20); }}>
        {(["all", "messages", "contacts", "posts", "comments", "progress", "reports"] as const).map((kind) => <MenuItem key={kind} value={kind}>
          {categoryLabel(kind)} ({allRows.filter((row) => kind === "all" || row.kind === kind).length})
        </MenuItem>)}
      </TextField>}
      {archive.isSuccess && !rows.length && <Typography color="text.secondary">{copy.emptyArchive}</Typography>}
      {rows.slice(0, limit).map((row) => <Box key={row.id} sx={{ py: 1.5 }}>
        {category === "all" && <Typography variant="caption" color="text.secondary">{categoryLabel(row.kind)}</Typography>}
        {row.title && <Typography fontWeight={600} sx={{ overflowWrap: "anywhere" }}>{row.title}</Typography>}
        <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{row.text}</Typography><Divider sx={{ mt: 1.5 }} />
      </Box>)}
      {rows.length > limit && <Button startIcon={<ChevronDown size={16} />} onClick={() => setLimit((value) => value + 20)}>{copy.more}</Button>}
    </DialogContent>
    <DialogActions><Button onClick={onClose}>{copy.back}</Button></DialogActions>
  </Dialog>;
};
