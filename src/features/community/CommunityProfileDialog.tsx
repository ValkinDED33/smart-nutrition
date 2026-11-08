import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch, TextField } from "@mui/material";
import { communityApi } from "@shared/api/community";
import type { OwnCommunityProfile } from "@shared/types/community";
import { communityErrorCopy, type CommunityDirectCopy } from "./communityDirectCopy";

export const CommunityProfileDialog = ({ profile, copy, onClose, onSaved }: {
  profile: OwnCommunityProfile | null; copy: CommunityDirectCopy; onClose: () => void; onSaved: () => void;
}) => {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [handle, setHandle] = useState(profile?.handle ?? "");
  const [discoverable, setDiscoverable] = useState(profile?.discoverable ?? false);
  const save = useMutation({ mutationFn: communityApi.saveProfile, onSuccess: onSaved });
  return <Dialog open onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="xs">
    <DialogTitle>{copy.profile}</DialogTitle>
    <form onSubmit={(event) => { event.preventDefault(); save.mutate({ displayName, handle, discoverable }); }}>
      <DialogContent>
        <Stack spacing={2}>
          {save.isError && <Alert severity="error">{communityErrorCopy(save.error, copy)}</Alert>}
          <TextField autoFocus required label={copy.name} value={displayName} onChange={(event) => setDisplayName(event.target.value)}
            slotProps={{ htmlInput: { minLength: 2, maxLength: 60 } }} disabled={save.isPending} />
          <TextField required label={copy.handle} value={handle} onChange={(event) => setHandle(event.target.value.toLowerCase())}
            slotProps={{ htmlInput: { minLength: 3, maxLength: 30, pattern: "[a-z0-9_]{3,30}", autoCapitalize: "none", autoCorrect: "off" } }} disabled={save.isPending} />
          <FormControlLabel control={<Switch checked={discoverable} onChange={(_, value) => setDiscoverable(value)} disabled={save.isPending} />} label={copy.discoverable} />
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={onClose} disabled={save.isPending}>{copy.cancel}</Button><Button type="submit" variant="contained" disabled={save.isPending}>{copy.save}</Button></DialogActions>
    </form>
  </Dialog>;
};
