import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, IconButton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { ArrowDown, ArrowLeft, Check, CheckCheck, Flag, MoreVertical, RotateCw, Send, Trash2 } from "lucide-react";
import { communityApi } from "@shared/api/community";
import type { CommunityConnection } from "@shared/types/community";
import { communityErrorCopy, type CommunityDirectCopy } from "./communityDirectCopy";
import { communityPollDelay, flattenCommunityMessages, newCommunityClientId } from "./communityDirectModel";

const COMMUNITY_CONNECTIONS = "connections";
const COMMUNITY_BORDER = "1px solid var(--sn-border-soft)";

export const CommunityConversation = ({ userId, connection, copy, onBack, onMenu, onReport }: {
  userId: string; connection: CommunityConnection; copy: CommunityDirectCopy; onBack: () => void;
  onMenu: (anchor: HTMLElement, connection: CommunityConnection) => void;
  onReport: (target: { messageId: string; conversationId: string }) => void;
}) => {
  const id = connection.id;
  const client = useQueryClient();
  const queryKey = ["community", userId, "messages", id];
  const history = useInfiniteQuery({
    queryKey, initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => communityApi.messages(id, pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined, gcTime: 0, retry: false,
    refetchInterval: (query) => communityPollDelay(query.state.fetchFailureCount), refetchIntervalInBackground: false,
  });
  const rows = flattenCommunityMessages(history.data?.pages ?? []);
  const latest = rows.at(-1);
  const scrollRoot = useRef<HTMLDivElement>(null);
  const lastNode = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const readSequence = useRef(0);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ clientMessageId: string; text: string } | null>(null);
  const [showLatest, setShowLatest] = useState(false);
  const [readError, setReadError] = useState(false);
  const read = useMutation({
    mutationFn: (messageId: string) => communityApi.read(id, messageId),
    onSuccess: (result) => {
      readSequence.current = Math.max(readSequence.current, result.readSequence);
      setReadError(false);
      void client.invalidateQueries({ queryKey: ["community", userId, COMMUNITY_CONNECTIONS] });
    },
    onError: () => setReadError(true),
  });
  const markRead = read.mutate;
  const latestId = latest?.id, latestSequence = latest?.sequence;
  useEffect(() => {
    if (!latestId || !latestSequence || !lastNode.current || !scrollRoot.current) return;
    const root = scrollRoot.current, node = lastNode.current;
    const acknowledge = () => {
      if (document.visibilityState === "visible" && latestSequence > readSequence.current) markRead(latestId);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) acknowledge();
    }, { root, threshold: 0.8 });
    const onVisible = () => {
      const bounds = node.getBoundingClientRect(), frame = root.getBoundingClientRect();
      if (bounds.top >= frame.top && bounds.bottom <= frame.bottom) acknowledge();
    };
    observer.observe(node);
    document.addEventListener("visibilitychange", onVisible);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", onVisible); };
  }, [latestId, latestSequence, markRead]);
  useEffect(() => {
    if (stickToBottom.current && scrollRoot.current) scrollRoot.current.scrollTop = scrollRoot.current.scrollHeight;
  }, [latest?.id, pending]);
  const send = useMutation({
    mutationFn: (input: { clientMessageId: string; text: string }) => communityApi.send(id, input),
    onSuccess: () => {
      setPending(null); setDraft(""); stickToBottom.current = true;
      void client.invalidateQueries({ queryKey });
      void client.invalidateQueries({ queryKey: ["community", userId, COMMUNITY_CONNECTIONS] });
    },
  });
  const confirmedPending = pending && rows.some((message) => message.clientMessageId === pending.clientMessageId && message.senderId === userId);
  const canMessage = connection.canMessage && history.data?.pages[0]?.canMessage !== false;
  const peerRead = history.data?.pages[0]?.peerReadSequence ?? 0;
  const toLatest = () => { stickToBottom.current = true; scrollRoot.current?.scrollTo({ top: scrollRoot.current.scrollHeight }); };
  return <Box data-community-conversation="true" sx={{ minWidth: 0, height: "100%", display: "flex", flexDirection: "column" }}>
    <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1, py: 0.75, borderBottom: COMMUNITY_BORDER, minHeight: 56 }}>
      <Tooltip title={copy.back}><IconButton aria-label={copy.back} onClick={onBack} sx={{ display: { md: "none" } }}><ArrowLeft size={20} /></IconButton></Tooltip>
      <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={700} noWrap>{connection.peer.displayName ?? copy.removed}</Typography>
        {connection.peer.handle && <Typography variant="caption" color="text.secondary" noWrap>@{connection.peer.handle}</Typography>}</Box>
      <Tooltip title={copy.actions}><IconButton aria-label={copy.actions} onClick={(event) => onMenu(event.currentTarget, connection)}><MoreVertical size={20} /></IconButton></Tooltip>
    </Stack>
    {history.isError && <Alert severity="error" action={<Button onClick={() => void history.refetch()}>{copy.retry}</Button>}>{communityErrorCopy(history.error, copy)}</Alert>}
    <Box ref={scrollRoot} role="log" aria-label={copy.dialogs} aria-live="off" onScroll={() => {
      const node = scrollRoot.current;
      if (node) { stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60; setShowLatest(!stickToBottom.current); }
    }} sx={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", p: { xs: 1, sm: 2 }, overflowAnchor: "auto" }}>
      {history.hasNextPage && <Button fullWidth disabled={history.isFetchingNextPage} onClick={async () => {
        const node = scrollRoot.current, height = node?.scrollHeight ?? 0;
        stickToBottom.current = false;
        await history.fetchNextPage();
        requestAnimationFrame(() => { if (node) node.scrollTop += node.scrollHeight - height; });
      }}>{copy.older}</Button>}
      {history.isPending && <Typography role="status" color="text.secondary">{copy.loading}</Typography>}
      {history.isSuccess && !rows.length && <Typography color="text.secondary" sx={{ p: 2, textAlign: "center" }}>{copy.noMessages}</Typography>}
      {rows.map((message, index) => {
        const own = message.senderId === userId;
        return <Box key={message.id} ref={index === rows.length - 1 ? lastNode : undefined} data-community-message={own ? "self" : "peer"}
          sx={{ display: "flex", justifyContent: own ? "flex-end" : "flex-start", py: 0.5 }}>
          <Box sx={{ maxWidth: "88%", minWidth: 0, px: 1.5, py: 1, borderRadius: 1, bgcolor: own ? "action.selected" : "var(--sn-surface-elevated)", border: COMMUNITY_BORDER }}>
            <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14 }}>{message.deleted ? copy.deleted : message.text}</Typography>
            <Stack direction="row" gap={0.75} alignItems="center" justifyContent="flex-end" sx={{ mt: 0.25 }}>
              <Typography variant="caption" color="text.secondary">{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Typography>
              {own && !message.deleted && <Tooltip title={message.sequence <= peerRead ? copy.read : copy.sent}>
                <Box component="span" aria-label={message.sequence <= peerRead ? copy.read : copy.sent} sx={{ display: "flex", color: message.sequence <= peerRead ? "primary.main" : "text.secondary" }}>{message.sequence <= peerRead ? <CheckCheck size={15} /> : <Check size={15} />}</Box>
              </Tooltip>}
              {!own && !message.deleted && <Tooltip title={copy.report}><IconButton size="small" aria-label={copy.report} onClick={() => onReport({ messageId: message.id, conversationId: id })}><Flag size={14} /></IconButton></Tooltip>}
            </Stack>
          </Box>
        </Box>;
      })}
      {pending && !confirmedPending && <Box sx={{ p: 1.5, ml: "auto", maxWidth: "88%", border: "1px dashed var(--sn-border-soft)", borderRadius: 1 }}>
        <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{pending.text}</Typography>
        <Typography variant="caption" role="status">{send.isPending ? copy.sending : copy.failed}</Typography>
      </Box>}
    </Box>
    {showLatest && <Button startIcon={<ArrowDown size={16} />} onClick={toLatest}>{copy.latest}</Button>}
    {readError && <Button size="small" startIcon={<RotateCw size={16} />} onClick={() => latest && read.mutate(latest.id)}>{copy.retry}</Button>}
    {!canMessage && <Alert severity="info" sx={{ borderRadius: 0 }}>{copy.blocked}</Alert>}
    {send.isError && <Alert severity="error" sx={{ borderRadius: 0 }} action={<Stack direction="row">
      <Tooltip title={copy.retry}><span><IconButton aria-label={copy.retry} disabled={!canMessage || !pending} onClick={() => pending && send.mutate(pending)}><RotateCw size={18} /></IconButton></span></Tooltip>
      <Tooltip title={copy.discard}><IconButton aria-label={copy.discard} onClick={() => { setPending(null); send.reset(); }}><Trash2 size={18} /></IconButton></Tooltip>
    </Stack>}>{communityErrorCopy(send.error, copy)}</Alert>}
    <Box component="form" onSubmit={(event) => {
      event.preventDefault();
      if (!canMessage || send.isPending || pending || !draft.trim()) return;
      const input = { clientMessageId: newCommunityClientId(), text: draft.trim() };
      setPending(input); send.mutate(input);
    }} sx={{ display: "flex", gap: 1, p: 1, pb: "max(8px, env(safe-area-inset-bottom))", borderTop: COMMUNITY_BORDER, alignItems: "flex-end" }}>
      <TextField fullWidth multiline maxRows={4} size="small" label={copy.message} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!canMessage || Boolean(pending)}
        slotProps={{ htmlInput: { maxLength: 2000 } }} />
      <Tooltip title={copy.send}><span><IconButton type="submit" color="primary" aria-label={copy.send} disabled={!canMessage || !draft.trim() || Boolean(pending)} sx={{ width: 44, height: 44 }}><Send size={21} /></IconButton></span></Tooltip>
    </Box>
  </Box>;
};
