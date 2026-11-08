import { useEffect, useState, type ReactNode } from "react";
import { useSelector } from "react-redux";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert, Avatar, Badge, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton,
  List, ListItem, ListItemButton, ListItemText, Menu, MenuItem, Stack, Tab, Tabs,
  TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from "@mui/material";
import { Archive, Ban, Check, Flag, MessageCircle, MoreVertical, RefreshCw, Search, UserPlus, UserRoundPen, Users, X } from "lucide-react";
import type { RootState } from "@app/store";
import { useLanguage } from "@shared/language";
import { communityApi } from "@shared/api/community";
import type { CommunityConnection } from "@shared/types/community";
import { CommunityArchiveDialog } from "./CommunityArchiveDialog";
import { CommunityConversation } from "./CommunityConversation";
import { CommunityProfileDialog } from "./CommunityProfileDialog";
import { CommunityReportDialog } from "./CommunityReportDialog";
import { communityErrorCopy, getCommunityDirectCopy } from "./communityDirectCopy";
import { communityDialogs, communityPollDelay, communityRequests } from "./communityDirectModel";

const COMMUNITY_CONNECTIONS = "connections";
const COMMUNITY_BORDER = "1px solid var(--sn-border-soft)";

const MobileConversation = ({ children, label, onClose }: { children: ReactNode; label: string; onClose: () => void }) => {
  const [viewport, setViewport] = useState(() => ({ height: window.visualViewport?.height ?? window.innerHeight, top: window.visualViewport?.offsetTop ?? 0 }));
  useEffect(() => {
    const update = () => setViewport({ height: window.visualViewport?.height ?? window.innerHeight, top: window.visualViewport?.offsetTop ?? 0 });
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return <Dialog open fullScreen onClose={onClose} aria-label={label}
    sx={{ top: viewport.top, height: viewport.height, bottom: "auto", "& .MuiDialog-paper": { height: "100%", m: 0, bgcolor: "background.default", pt: "env(safe-area-inset-top)" } }}>{children}</Dialog>;
};

export const CommunityHubCard = () => {
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  return userId ? <CommunityWorkspace key={userId} userId={userId} /> : null;
};

const CommunityWorkspace = ({ userId }: { userId: string }) => {
  const { appLanguage } = useLanguage();
  const copy = getCommunityDirectCopy(appLanguage);
  const mobile = useMediaQuery(useTheme().breakpoints.down("md"));
  const client = useQueryClient();
  const rootKey = ["community", userId];
  const capabilities = useQuery({ queryKey: [...rootKey, "capabilities"], queryFn: ({ signal }) => communityApi.capabilities(signal), retry: false, gcTime: 0 });
  const enabled = capabilities.data?.enabled === true;
  const profile = useQuery({ queryKey: [...rootKey, "profile"], queryFn: ({ signal }) => communityApi.profile(signal), enabled, retry: false, gcTime: 0 });
  const connections = useInfiniteQuery({
    queryKey: [...rootKey, COMMUNITY_CONNECTIONS], initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => communityApi.connections(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined, enabled, retry: false, gcTime: 0,
    refetchInterval: (query) => communityPollDelay(query.state.fetchFailureCount), refetchIntervalInBackground: false,
  });
  const items = [...new Map((connections.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [item.id, item])).values()];
  const dialogs = communityDialogs(items), requests = communityRequests(items);
  const [tab, setTab] = useState("dialogs");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((item) => item.id === selectedId);
  const [profileOpen, setProfileOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [menu, setMenu] = useState<{ anchor: HTMLElement; connection: CommunityConnection } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "block"; userId: string } | { kind: "disconnect"; id: string } | null>(null);
  const [report, setReport] = useState<{ targetUserId?: string; messageId?: string; conversationId?: string } | null>(null);
  const people = useInfiniteQuery({
    queryKey: [...rootKey, "people", searchTerm], initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => communityApi.people(searchTerm, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: enabled && tab === "people" && searchTerm.length >= 3, retry: false, gcTime: 0,
  });
  const action = useMutation({ mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => { setConfirm(null); void client.invalidateQueries({ queryKey: [...rootKey, COMMUNITY_CONNECTIONS] }); void client.invalidateQueries({ queryKey: [...rootKey, "people"] }); void client.invalidateQueries({ queryKey: [...rootKey, "messages"] }); },
  });
  const run = (work: () => Promise<unknown>) => action.mutate(work);
  const icon = (label: string, node: ReactNode, onClick: () => void, disabled = false) =>
    <Tooltip title={label}><span><IconButton aria-label={label} onClick={onClick} disabled={disabled}>{node}</IconButton></span></Tooltip>;
  const incomingCount = items.filter((item) => item.state === "pending" && item.incoming).length;
  const conversation = selected && <CommunityConversation key={selected.id} userId={userId} connection={selected} copy={copy}
    onBack={() => setSelectedId(null)} onMenu={(anchor, connection) => setMenu({ anchor, connection })} onReport={setReport} />;
  const loadMoreConnections = connections.hasNextPage && <Button fullWidth disabled={connections.isFetchingNextPage} onClick={() => void connections.fetchNextPage()}>{copy.more}</Button>;

  return <Box data-community-workspace="true" sx={{ minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ borderBottom: COMMUNITY_BORDER, gap: 0.5, flexWrap: { xs: "wrap", sm: "nowrap" } }}>
      <Tabs value={tab} onChange={(_, value: string) => { setTab(value); if (mobile) setSelectedId(null); }} variant="scrollable" scrollButtons="auto" aria-label={copy.title}
        sx={{ minWidth: 0, flex: "1 1 210px", minHeight: 44, "& .MuiTab-root": { minWidth: 0, minHeight: 44, px: { xs: 1, sm: 2 }, textTransform: "none", fontSize: 13 } }}>
        <Tab value="dialogs" label={copy.dialogs} /><Tab value="people" label={copy.people} />
        <Tab value="requests" label={<Badge badgeContent={incomingCount} color="primary" sx={{ pr: incomingCount ? 1 : 0 }}>{copy.requests}</Badge>} />
      </Tabs>
      <Stack direction="row" sx={{ ml: "auto" }}>
        {enabled && icon(copy.profile, <UserRoundPen size={19} />, () => setProfileOpen(true), profile.isPending || profile.isError)}
        {icon(copy.archive, <Archive size={19} />, () => setArchiveOpen(true))}
        {icon(copy.refresh, <RefreshCw size={18} />, () => { void client.invalidateQueries({ queryKey: rootKey }); }, connections.isFetching)}
      </Stack>
    </Stack>
    {capabilities.isPending && <Typography role="status" sx={{ p: 2 }}>{copy.loading}</Typography>}
    {capabilities.isError && <Alert severity="error" sx={{ my: 1 }}>{communityErrorCopy(capabilities.error, copy)}</Alert>}
    {capabilities.isSuccess && !enabled && <Alert severity="info" sx={{ my: 2 }}>{copy.unavailable}</Alert>}
    {enabled && <>
      {(connections.isError || profile.isError || action.isError) && <Alert severity="error" onClose={action.isError ? () => action.reset() : undefined} sx={{ my: 1 }}>
        {communityErrorCopy(action.error ?? connections.error ?? profile.error, copy)}
      </Alert>}
      {tab === "dialogs" && <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", md: "minmax(240px, .8fr) minmax(0,2fr)" },
        height: { xs: "min(580px, 65dvh)", md: "clamp(400px, calc(100dvh - 300px), 720px)" }, minHeight: 260, borderBottom: COMMUNITY_BORDER }}>
        <Box sx={{ overflowY: "auto", minWidth: 0, borderRight: { md: COMMUNITY_BORDER } }}>
          {connections.isPending && <Typography role="status" sx={{ p: 2 }}>{copy.loading}</Typography>}
          {connections.isSuccess && !dialogs.length && <Stack spacing={1} alignItems="center" sx={{ py: 5, px: 2, textAlign: "center" }}>
            <MessageCircle size={28} /><Typography color="text.secondary">{copy.noDialogs}</Typography><Button startIcon={<Users size={17} />} onClick={() => setTab("people")}>{copy.people}</Button>
          </Stack>}
          <List disablePadding>{dialogs.map((item) => <ListItemButton key={item.id} selected={item.id === selectedId} onClick={() => setSelectedId(item.id)} sx={{ gap: 1.25, minHeight: 72 }}>
            <Avatar sx={{ width: 38, height: 38, bgcolor: "action.selected", color: "primary.main" }}>{item.peer.displayName?.slice(0, 1) ?? "?"}</Avatar>
            <ListItemText primary={item.peer.displayName ?? copy.removed} secondary={item.blocked || !item.canMessage ? copy.blocked : item.peer.handle ? `@${item.peer.handle}` : ""}
              slotProps={{ primary: { noWrap: true, fontWeight: 600 }, secondary: { noWrap: true } }} />
            {item.unread > 0 && <Badge badgeContent={item.unread} max={99} color="primary" sx={{ mr: 1 }} />}
          </ListItemButton>)}</List>{loadMoreConnections}
        </Box>
        {!mobile && (conversation ?? <Stack alignItems="center" justifyContent="center" spacing={1} sx={{ p: 2 }}><MessageCircle size={28} /><Typography color="text.secondary">{copy.select}</Typography></Stack>)}
      </Box>}
      {mobile && selected && <MobileConversation label={copy.dialogs} onClose={() => setSelectedId(null)}>{conversation}</MobileConversation>}
      {tab === "people" && <Box sx={{ py: 2 }}>
        <Box component="form" onSubmit={(event) => { event.preventDefault(); if (searchInput.trim().length >= 3) setSearchTerm(searchInput.trim()); }} sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
          <TextField fullWidth size="small" label={copy.search} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} helperText={copy.searchHint}
            slotProps={{ htmlInput: { minLength: 3, maxLength: 40 } }} />
          <Tooltip title={copy.searchAction}><span><IconButton type="submit" aria-label={copy.searchAction} disabled={searchInput.trim().length < 3 || people.isFetching} sx={{ width: 40, height: 40 }}><Search size={21} /></IconButton></span></Tooltip>
        </Box>
        {!profile.isPending && !profile.data?.profile && <Button startIcon={<UserRoundPen size={18} />} onClick={() => setProfileOpen(true)}>{copy.createProfile}</Button>}
        {people.isFetching && <Typography role="status" sx={{ p: 1 }}>{copy.loading}</Typography>}
        {people.isError && <Alert severity="error" action={<Button onClick={() => void people.refetch()}>{copy.retry}</Button>}>{communityErrorCopy(people.error, copy)}</Alert>}
        {people.isSuccess && !people.data.pages.some((page) => page.items.length) && <Typography color="text.secondary" sx={{ py: 3 }}>{copy.noPeople}</Typography>}
        <List>{people.data?.pages.flatMap((page) => page.items).map((person) => {
          const connection = items.find((item) => item.peer.userId === person.userId);
          return <ListItem key={person.userId} sx={{ px: 0, gap: 1, flexWrap: "wrap", borderBottom: COMMUNITY_BORDER }}>
            <Avatar sx={{ width: 38, height: 38 }}>{person.displayName.slice(0, 1)}</Avatar>
            <ListItemText primary={person.displayName} secondary={`@${person.handle}`} sx={{ minWidth: 110 }} slotProps={{ primary: { sx: { overflowWrap: "anywhere" } }, secondary: { sx: { overflowWrap: "anywhere" } } }} />
            <Stack direction="row">
              {connection?.canMessage ? icon(copy.dialogs, <MessageCircle size={19} />, () => { setSelectedId(connection.id); setTab("dialogs"); }) :
                connection?.state === "pending" ? <Typography variant="caption" sx={{ maxWidth: 100 }}>{copy.pending}</Typography> :
                icon(copy.add, <UserPlus size={19} />, () => profile.data?.profile ? run(() => communityApi.requestFriend(person.userId)) : setProfileOpen(true), action.isPending)}
              {icon(copy.report, <Flag size={17} />, () => setReport({ targetUserId: person.userId }))}
              {icon(copy.block, <Ban size={17} />, () => setConfirm({ kind: "block", userId: person.userId }), action.isPending)}
            </Stack>
          </ListItem>;
        })}</List>
        {people.hasNextPage && <Button disabled={people.isFetchingNextPage} onClick={() => void people.fetchNextPage()}>{copy.more}</Button>}
      </Box>}
      {tab === "requests" && <Box sx={{ py: 1 }}>
        {connections.isPending && <Typography role="status" sx={{ p: 2 }}>{copy.loading}</Typography>}
        {connections.isSuccess && !requests.length && <Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>{copy.noRequests}</Typography>}
        <List>{requests.map((item) => <ListItem key={item.id} sx={{ px: 0, gap: 1, flexWrap: "wrap", borderBottom: COMMUNITY_BORDER }}>
          <ListItemText primary={item.peer.displayName ?? copy.removed} secondary={item.blockedByMe ? copy.blocked : item.incoming ? copy.incoming : copy.outgoing}
            sx={{ minWidth: 120 }} slotProps={{ primary: { sx: { overflowWrap: "anywhere" } } }} />
          <Stack direction="row" spacing={0.5}>
            {item.blockedByMe ? <Button disabled={action.isPending} onClick={() => run(() => communityApi.block(item.peer.userId, false))}>{copy.unblock}</Button> : item.requestId && <>
              {item.incoming && icon(copy.accept, <Check size={20} />, () => run(() => communityApi.respond(item.requestId!, "accept")), action.isPending)}
              {icon(item.incoming ? copy.decline : copy.cancel, <X size={20} />, () => run(() => communityApi.respond(item.requestId!, item.incoming ? "decline" : "cancel")), action.isPending)}
              <Tooltip title={copy.actions}><IconButton aria-label={copy.actions} onClick={(event) => setMenu({ anchor: event.currentTarget, connection: item })}><MoreVertical size={19} /></IconButton></Tooltip>
            </>}
          </Stack>
        </ListItem>)}</List>{loadMoreConnections}
      </Box>}
    </>}
    <Menu open={Boolean(menu)} anchorEl={menu?.anchor} onClose={() => setMenu(null)}>
      <MenuItem onClick={() => { if (menu) setReport({ targetUserId: menu.connection.peer.userId }); setMenu(null); }}><Flag size={17} style={{ marginRight: 12 }} />{copy.report}</MenuItem>
      <MenuItem onClick={() => {
        if (menu?.connection.blockedByMe) run(() => communityApi.block(menu.connection.peer.userId, false));
        else if (menu) setConfirm({ kind: "block", userId: menu.connection.peer.userId });
        setMenu(null);
      }}><Ban size={17} style={{ marginRight: 12 }} />{menu?.connection.blockedByMe ? copy.unblock : copy.block}</MenuItem>
      <MenuItem onClick={() => { if (menu) setConfirm({ kind: "disconnect", id: menu.connection.id }); setMenu(null); }}>{copy.disconnect}</MenuItem>
    </Menu>
    {confirm && <Dialog open onClose={action.isPending ? undefined : () => setConfirm(null)} maxWidth="xs" fullWidth>
      <DialogTitle>{confirm.kind === "block" ? copy.confirmBlock : copy.confirmDisconnect}</DialogTitle>
      {action.isError && <DialogContent><Alert severity="error">{communityErrorCopy(action.error, copy)}</Alert></DialogContent>}
      <DialogActions><Button onClick={() => setConfirm(null)} disabled={action.isPending}>{copy.cancel}</Button><Button color="error" disabled={action.isPending} onClick={() => {
        run(() => confirm.kind === "block" ? communityApi.block(confirm.userId, true) : communityApi.disconnect(confirm.id));
      }}>{copy.confirm}</Button></DialogActions>
    </Dialog>}
    {profileOpen && <CommunityProfileDialog profile={profile.data?.profile ?? null} copy={copy} onClose={() => setProfileOpen(false)} onSaved={() => {
      setProfileOpen(false); void client.invalidateQueries({ queryKey: [...rootKey, "profile"] });
    }} />}
    {archiveOpen && <CommunityArchiveDialog userId={userId} copy={copy} onClose={() => setArchiveOpen(false)} />}
    {report && <CommunityReportDialog target={report} copy={copy} onClose={() => setReport(null)} />}
  </Box>;
};
