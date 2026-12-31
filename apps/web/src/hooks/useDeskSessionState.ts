import { useEffect, useState } from 'react';
import type { DeskId, DeskLiveState, NativeCodexSessionItem } from '@agent-studio/shared';
import { coalesceDisplayEvents } from '../components/TaskEventFeed.tsx';
import { countProjectSessions } from '../components/NativeSessionList.tsx';
import { useStudioStore } from '../state/studioStore.ts';

export function useDeskSessionState(deskId: DeskId | null, desk: DeskLiveState | null) {
  const tasks = useStudioStore((s) => s.tasks);
  const requestedTaskSelection = useStudioStore((s) => s.requestedTaskSelection);
  const nativeCodexSessions = useStudioStore((s) => s.nativeCodexSessions);
  const nativeAgySessions = useStudioStore((s) => s.nativeAgySessions);
  const eventsByTaskId = useStudioStore((s) => s.eventsByTaskId);
  const nativeEventsByThreadId = useStudioStore((s) => s.nativeEventsByThreadId);
  const loadingNativeThreadId = useStudioStore((s) => s.loadingNativeThreadId);
  const loadTaskEvents = useStudioStore((s) => s.loadTaskEvents);
  const loadNativeSessionEvents = useStudioStore((s) => s.loadNativeSessionEvents);
  const loadTaskDiff = useStudioStore((s) => s.loadTaskDiff);

  const [tab, setTab] = useState<'stream' | 'diff' | 'native'>('stream');
  const [viewedTaskId, setViewedTaskId] = useState<string | null>(null);
  const [isNewSession, setIsNewSession] = useState(false);
  const [resumeThreadId, setResumeThreadId] = useState<string | null>(null);
  const [resumeSessionTitle, setResumeSessionTitle] = useState<string | null>(null);
  const [resumeSourceBadge, setResumeSourceBadge] = useState<string | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const isAntigravity = desk?.definition.engine === 'antigravity';
  const deskTasks = tasks.filter((t) => t.deskId === deskId);
  const activeTask = isNewSession
    ? null
    : (deskTasks.find((t) => t.id === (viewedTaskId ?? desk?.activeTaskId)) ?? deskTasks[0] ?? null);

  const nativeSessions = isAntigravity ? nativeAgySessions : nativeCodexSessions;
  const projectSessionCount = countProjectSessions(nativeSessions);

  useEffect(() => {
    setViewedTaskId(desk?.activeTaskId ?? null);
    setIsNewSession(false);
    setResumeThreadId(null);
    setResumeSessionTitle(null);
    setResumeSourceBadge(null);
    setTab('stream');
  }, [deskId, desk?.activeTaskId]);

  useEffect(() => {
    if (!requestedTaskSelection || requestedTaskSelection.deskId !== deskId) {
      return;
    }
    if (requestedTaskSelection.taskId === null) {
      setIsNewSession(true);
      setViewedTaskId(null);
    } else {
      setIsNewSession(false);
      setViewedTaskId(requestedTaskSelection.taskId);
    }
    setResumeThreadId(null);
    setResumeSessionTitle(null);
    setResumeSourceBadge(null);
    setTab('stream');
  }, [deskId, requestedTaskSelection]);

  useEffect(() => {
    if (!activeTask) {
      return;
    }
    void loadTaskEvents(activeTask.id);
    if (tab === 'diff') {
      setLoadingDiff(true);
      void loadTaskDiff(activeTask.id).finally(() => setLoadingDiff(false));
    }
  }, [activeTask?.id, tab, loadTaskEvents, loadTaskDiff]);

  const rawEvents = activeTask
    ? (eventsByTaskId[activeTask.id] ?? [])
    : resumeThreadId
      ? (nativeEventsByThreadId[resumeThreadId] ?? [])
      : [];

  const coalescedCount = activeTask
    ? coalesceDisplayEvents(rawEvents, activeTask.prompt).length
    : coalesceDisplayEvents(rawEvents).length;

  const isLoadingNativeHistory = Boolean(!activeTask && resumeThreadId && loadingNativeThreadId === resumeThreadId);

  const selectNativeSession = async (sess: NativeCodexSessionItem) => {
    setTab('stream');
    const localMatch = deskTasks.find((t) => t.sessionThreadId === sess.threadId);
    if (localMatch) {
      setIsNewSession(false);
      setViewedTaskId(localMatch.id);
      setResumeThreadId(null);
      setResumeSessionTitle(null);
      setResumeSourceBadge(null);
      void loadTaskEvents(localMatch.id);
      return;
    }

    setIsNewSession(true);
    setResumeThreadId(sess.threadId);
    setResumeSessionTitle(sess.title);
    setResumeSourceBadge(sess.sourceBadge ?? null);

    if (!desk) {
      return;
    }
    try {
      const res = await loadNativeSessionEvents(desk.definition.engine, sess.threadId);
      if (res.linkedTaskId && deskTasks.some((t) => t.id === res.linkedTaskId)) {
        setIsNewSession(false);
        setViewedTaskId(res.linkedTaskId);
        setResumeThreadId(null);
        setResumeSessionTitle(null);
        setResumeSourceBadge(null);
      }
    } catch {
      // Non-fatal: still allows sending resume message directly
    }
  };

  return {
    tab,
    setTab,
    isAntigravity: Boolean(isAntigravity),
    deskTasks,
    activeTask,
    events: rawEvents,
    coalescedCount,
    nativeSessions,
    projectSessionCount,
    isNewSession,
    setIsNewSession,
    setViewedTaskId,
    resumeThreadId,
    setResumeThreadId,
    resumeSessionTitle,
    setResumeSessionTitle,
    resumeSourceBadge,
    setResumeSourceBadge,
    isLoadingNativeHistory,
    loadingDiff,
    setLoadingDiff,
    selectNativeSession,
  };
}
