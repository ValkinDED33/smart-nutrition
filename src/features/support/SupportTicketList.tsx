import { Box, Chip, List, ListItemButton, Stack, Typography } from "@mui/material";
import { MessageCircle } from "lucide-react";
import type { AppLanguage } from "@shared/types/i18n";
import type { SupportTicket } from "@shared/types/support";
import { getSupportCopy, supportDate } from "./supportCopy";

export const SupportTicketList = ({ tickets, language, onOpen, admin = false }: {
  tickets: SupportTicket[]; language: AppLanguage; onOpen: (id: string) => void; admin?: boolean;
}) => {
  const copy = getSupportCopy(language);
  return <List disablePadding aria-label={admin ? copy.admin : copy.mine}>
    {tickets.map((ticket) => <ListItemButton key={ticket.id} onClick={() => onOpen(ticket.id)}
      sx={{ alignItems: "flex-start", minWidth: 0, py: 1.5, px: 0, borderBottom: "1px solid var(--sn-border-soft)" }}>
      <Stack spacing={0.75} sx={{ minWidth: 0, width: "100%" }}>
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
          <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere", flex: "1 1 160px" }}>{ticket.subject}</Typography>
          {ticket.unread && <Box component="span" role="status" aria-label={admin ? copy.adminUnread : copy.unread}
            sx={{ display: "inline-flex", color: "var(--sn-accent)" }}><MessageCircle size={18} aria-hidden="true" /></Box>}
          <Chip size="small" label={copy.statuses[ticket.status]} sx={{ maxWidth: "100%", height: "auto", minHeight: 24,
            "& .MuiChip-label": { whiteSpace: "normal", py: 0.25 } }} />
        </Stack>
        <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>{admin ? `#${ticket.id} · ` : ""}{copy.categories[ticket.category]}</Typography>
        {admin && <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{ticket.userName} · {ticket.userEmail}</Typography>}
        <Typography variant="caption" color="text.secondary">
          {copy.created}: {supportDate(ticket.createdAt, language)} · {copy.lastReply}: {ticket.lastSupportMessageAt ? supportDate(ticket.lastSupportMessageAt, language) : copy.noReply}
          {admin ? ` · ${copy.updated}: ${supportDate(ticket.updatedAt, language)}` : ""}
        </Typography>
      </Stack>
    </ListItemButton>)}
    {tickets.length === 0 && <Typography color="text.secondary" sx={{ py: 1 }}>{copy.empty}</Typography>}
  </List>;
};
