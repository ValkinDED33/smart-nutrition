import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { communityApi } from "@shared/api/community";
import { newCommunityClientId } from "./communityDirectModel";
import { communityErrorCopy, type CommunityDirectCopy } from "./communityDirectCopy";

export const CommunityReportDialog = ({ target, copy, onClose }: {
  target: { targetUserId?: string; messageId?: string; conversationId?: string }; copy: CommunityDirectCopy; onClose: () => void;
}) => {
  const [reason, setReason] = useState("");
  const [clientMessageId] = useState(newCommunityClientId);
  const report = useMutation({ mutationFn: () => communityApi.report({ ...target, reason, clientMessageId }) });
  return <Dialog open onClose={report.isPending ? undefined : onClose} fullWidth maxWidth="xs">
    <DialogTitle>{copy.report}</DialogTitle>
    <form onSubmit={(event) => { event.preventDefault(); report.mutate(); }}>
      <DialogContent>
        {report.isError && <Alert severity="error" sx={{ mb: 2 }}>{communityErrorCopy(report.error, copy)}</Alert>}
        {report.isSuccess ? <Alert severity="success" role="status">{copy.reportSaved}</Alert> :
          <TextField autoFocus fullWidth multiline minRows={3} label={copy.reason} required value={reason}
            onChange={(event) => setReason(event.target.value)} disabled={report.isPending} slotProps={{ htmlInput: { minLength: 3, maxLength: 500 } }} />}
      </DialogContent>
      <DialogActions><Button onClick={onClose} disabled={report.isPending}>{copy.back}</Button>
        {!report.isSuccess && <Button type="submit" disabled={report.isPending || reason.trim().length < 3}>{copy.report}</Button>}</DialogActions>
    </form>
  </Dialog>;
};
