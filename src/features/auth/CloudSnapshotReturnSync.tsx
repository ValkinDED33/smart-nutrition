import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { Alert, Button, LinearProgress } from "@mui/material";
import { RefreshCw } from "lucide-react";
import type { AppDispatch, RootState } from "@app/store";
import { useLanguage } from "@shared/language";
import { getSyncOutboxMeta } from "@shared/lib/syncOutbox";
import { pullLatestCloudSnapshot } from "./authSlice";

const copyByLanguage = {
  uk: { loading: "Оновлюємо дані", failed: "Не вдалося оновити дані. На екрані можуть залишатися попередні записи.", retry: "Оновити дані" },
  pl: { loading: "Odświeżam dane", failed: "Nie udało się odświeżyć danych. Na ekranie mogą być widoczne wcześniejsze wpisy.", retry: "Odśwież dane" },
  en: { loading: "Refreshing data", failed: "Could not refresh your data. The screen may be out of date.", retry: "Refresh data" },
};

type ReturnRead = {
  active: boolean;
  paused: boolean;
  queued: boolean;
  pending: boolean;
  request: { abort: () => void } | null;
};

export const CloudSnapshotReturnSync = ({ paused = false }: { paused?: boolean }) => {
  const ownerId = useSelector((state: RootState) => state.auth.user?.id);
  return ownerId ? <ReturnSyncSession key={ownerId} ownerId={ownerId} paused={paused} /> : null;
};

const ReturnSyncSession = ({ ownerId, paused }: { ownerId: string; paused: boolean }) => {
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const { appLanguage } = useLanguage();
  const copy = appLanguage === "uk" ? copyByLanguage.uk : appLanguage === "pl" ? copyByLanguage.pl : copyByLanguage.en;
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const readRef = useRef<ReturnRead>({ active: false, paused, queued: false, pending: false, request: null });

  const flushRead = useCallback(function flushQueuedRead() {
    const read = readRef.current;
    if (!read.active || !read.queued || read.pending || read.paused || document.visibilityState === "hidden") return;
    const { auth } = store.getState();
    if (!auth.isAuthenticated || auth.user?.id !== ownerId || auth.syncMode !== "remote-cloud" || auth.syncStatus === "syncing" ||
      auth.syncOutbox.pendingChanges > 0 || getSyncOutboxMeta().pendingChanges > 0) return;
    read.queued = false;
    read.pending = true;
    setStatus("loading");
    const request = dispatch(pullLatestCloudSnapshot({ expectedUserId: ownerId, preserveLocalChanges: true,
      requiredSlices: ["profile", "meal", "water"] }));
    read.request = request;
    void request.then((result) => {
      if (!read.active || store.getState().auth.user?.id !== ownerId) return;
      read.pending = false;
      read.request = null;
      if (pullLatestCloudSnapshot.fulfilled.match(result)) setStatus("idle");
      else if (result.meta.condition) {
        read.queued = true;
        setStatus("idle");
        return;
      } else if (result.meta.aborted) {
        read.queued = true;
        setStatus("idle");
      } else setStatus("failed");
      if (read.queued) flushQueuedRead();
    });
  }, [dispatch, ownerId, store]);

  useEffect(() => {
    const read = readRef.current;
    read.active = true;
    let away = document.visibilityState === "hidden";
    const markAway = () => { away = true; };
    const refreshOnReturn = () => {
      if (document.visibilityState === "hidden") { away = true; return; }
      if (!away) return;
      away = false;
      read.queued = true;
      flushRead();
    };
    const unsubscribe = store.subscribe(flushRead);
    window.addEventListener("blur", markAway);
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      read.active = false;
      read.request?.abort();
      unsubscribe();
      window.removeEventListener("blur", markAway);
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [flushRead, store]);

  useEffect(() => {
    const read = readRef.current;
    read.paused = paused;
    if (paused) {
      if (read.pending) read.queued = true;
      read.request?.abort();
    } else flushRead();
  }, [flushRead, paused]);

  if (status === "loading") return <LinearProgress aria-label={copy.loading} />;
  if (status !== "failed") return null;
  return <Alert severity="warning" action={
    <Button color="inherit" size="small" disabled={paused} startIcon={<RefreshCw size={16} />} sx={{ minHeight: 44 }} onClick={() => {
      if (readRef.current.pending) return;
      readRef.current.queued = true;
      flushRead();
    }}>{copy.retry}</Button>
  }>{copy.failed}</Alert>;
};
