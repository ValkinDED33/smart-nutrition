import { useCallback, useMemo, useRef, useState } from "react";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import {
  createInitialMealActionFeedbackState,
  createMealActionConfirmedState,
  createMealActionFailedState,
  createMealActionSavingState,
  resolveMealActionNotice,
  type MealActionFeedbackCopy,
  type MealActionKind,
} from "./mealActionFeedbackModel";

const getFailedMealActionCopy = (
  copy: MealActionFeedbackCopy,
  kind: MealActionKind
) => {
  switch (kind) {
    case "add":
      return copy.failed.add;
    case "edit":
      return copy.failed.edit;
    case "delete":
      return copy.failed.delete;
    case "repeat":
      return copy.failed.repeat;
    case "saveTemplate":
      return copy.failed.saveTemplate;
    case "applyTemplate":
      return copy.failed.applyTemplate;
    case "saveProduct":
      return copy.failed.saveProduct;
  }
};

export const useMealActionFeedback = (copy: MealActionFeedbackCopy) => {
  const [feedback, setFeedback] = useState(createInitialMealActionFeedbackState);
  const retryActionRef = useRef<{ run: () => Promise<unknown>; isCurrent: () => boolean } | null>(null);
  const pendingActionIdsRef = useRef(new Set<string>());
  const [pendingActionIds, setPendingActionIds] = useState<string[]>([]);
  const feedbackRevisionRef = useRef(0);

  const notice = useMemo(
    () => resolveMealActionNotice(feedback, copy),
    [copy, feedback]
  );

  const clearFeedback = useCallback(() => {
    feedbackRevisionRef.current += 1;
    retryActionRef.current = null;
    setFeedback(createInitialMealActionFeedbackState());
  }, []);

  const runMealAction = useCallback(
    async ({
      actionId,
      kind,
      action,
    }: {
      actionId: string;
      kind: MealActionKind;
      action: () => Promise<unknown>;
    }) => {
      if (pendingActionIdsRef.current.has(actionId)) return false;
      const owner = captureRemoteStateOwner();
      pendingActionIdsRef.current.add(actionId);
      setPendingActionIds([...pendingActionIdsRef.current]);
      const feedbackRevision = ++feedbackRevisionRef.current;
      retryActionRef.current = null;
      setFeedback(createMealActionSavingState(kind, actionId));

      try {
        await action();
        if (!owner.isCurrent()) {
          if (feedbackRevision === feedbackRevisionRef.current) clearFeedback();
          return false;
        }
        if (feedbackRevision === feedbackRevisionRef.current) {
          setFeedback(createMealActionConfirmedState(kind, actionId));
        }
        return true;
      } catch {
        if (!owner.isCurrent()) {
          if (feedbackRevision === feedbackRevisionRef.current) clearFeedback();
          return false;
        }
        if (feedbackRevision === feedbackRevisionRef.current) {
          retryActionRef.current = { run: action, isCurrent: owner.isCurrent };
          setFeedback(
            createMealActionFailedState({
              kind,
              actionId,
              message: getFailedMealActionCopy(copy, kind),
            })
          );
        }
        return false;
      } finally {
        pendingActionIdsRef.current.delete(actionId);
        setPendingActionIds([...pendingActionIdsRef.current]);
      }
    },
    [clearFeedback, copy]
  );

  const retryMealAction = useCallback(async () => {
    const retryAction = retryActionRef.current;

    if (!retryAction || feedback.status !== "failed") {
      return false;
    }
    if (!retryAction.isCurrent()) {
      clearFeedback();
      return false;
    }

    return runMealAction({
      actionId: feedback.actionId,
      kind: feedback.kind,
      action: retryAction.run,
    });
  }, [clearFeedback, feedback, runMealAction]);

  const isSavingAction = useCallback(
    (actionId: string) => pendingActionIds.includes(actionId),
    [pendingActionIds]
  );

  return {
    feedback,
    notice,
    runMealAction,
    retryMealAction,
    clearFeedback,
    isSavingAction,
  };
};
