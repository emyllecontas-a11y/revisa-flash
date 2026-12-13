// src/contexts/StudyLaunchContext.tsx
// Guarda de ONDE veio a sessão de estudo em andamento (a ocorrência do calendário que
// a usuária iniciou pelo botão "Iniciar atividade") e o check-in pendente da Comunidade.
// Persiste em localStorage por usuária, no mesmo padrão do ActiveSessionContext.

import React, {
  createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode,
} from 'react';
import type { StudyPlanEvent } from '@/types/study-plan';

/** Cópia enxuta da ocorrência do calendário que originou a sessão. */
export type LaunchOrigin = Pick<
  StudyPlanEvent,
  | 'id' | 'date' | 'startTime' | 'endTime' | 'taskId' | 'taskName' | 'taskColor'
  | 'activityType' | 'theme' | 'status' | 'sourceType' | 'sourceId' | 'isOverride' | 'isExtra'
  | 'topicId' | 'topicName' | 'topicIds' | 'discipline' | 'lessonDescription' | 'lessonTopic'
>;

export interface PendingCheckin {
  materia: string;
  minutes: number;
}

interface LaunchState {
  origin: LaunchOrigin | null;
  pendingCheckin: PendingCheckin | null;
}

const initialState: LaunchState = { origin: null, pendingCheckin: null };

interface StudyLaunchContextType {
  origin: LaunchOrigin | null;
  pendingCheckin: PendingCheckin | null;
  setOrigin: (event: StudyPlanEvent) => void;
  clearOrigin: () => void;
  setPendingCheckin: (p: PendingCheckin) => void;
  clearPendingCheckin: () => void;
}

const StudyLaunchContext = createContext<StudyLaunchContextType | undefined>(undefined);

function storageKey(userId: string | null): string | null {
  return userId ? `revisaflash_launch_${userId}` : null;
}

function loadState(userId: string | null): LaunchState {
  const key = storageKey(userId);
  if (!key) return initialState;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return initialState;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return initialState;
    return {
      origin: parsed.origin && typeof parsed.origin === 'object' ? parsed.origin : null,
      pendingCheckin:
        parsed.pendingCheckin && typeof parsed.pendingCheckin === 'object'
          ? parsed.pendingCheckin
          : null,
    };
  } catch {
    return initialState;
  }
}

function toOrigin(e: StudyPlanEvent): LaunchOrigin {
  return {
    id: e.id,
    date: e.date,
    startTime: e.startTime,
    endTime: e.endTime,
    taskId: e.taskId,
    taskName: e.taskName,
    taskColor: e.taskColor,
    activityType: e.activityType,
    theme: e.theme,
    status: e.status,
    sourceType: e.sourceType,
    sourceId: e.sourceId,
    isOverride: e.isOverride,
    isExtra: e.isExtra,
    topicId: e.topicId ?? null,
    topicName: e.topicName ?? null,
    topicIds: e.topicIds,
    discipline: e.discipline ?? null,
    lessonDescription: e.lessonDescription ?? null,
    lessonTopic: e.lessonTopic ?? null,
  };
}

export const StudyLaunchProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [userId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? localStorage.getItem('revisaflash_user_id') : null,
  );
  const [state, setState] = useState<LaunchState>(initialState);
  const loadedRef = useRef(false);

  useEffect(() => {
    if (!userId) return;
    setState(loadState(userId));
    loadedRef.current = true;
  }, [userId]);

  useEffect(() => {
    if (!loadedRef.current) return;
    const key = storageKey(userId);
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch { /* ignore */ }
  }, [state, userId]);

  const setOrigin = useCallback((event: StudyPlanEvent) => {
    setState(prev => ({ ...prev, origin: toOrigin(event) }));
  }, []);
  const clearOrigin = useCallback(() => {
    setState(prev => (prev.origin ? { ...prev, origin: null } : prev));
  }, []);
  const setPendingCheckin = useCallback((p: PendingCheckin) => {
    setState(prev => ({ ...prev, pendingCheckin: p }));
  }, []);
  const clearPendingCheckin = useCallback(() => {
    setState(prev => (prev.pendingCheckin ? { ...prev, pendingCheckin: null } : prev));
  }, []);

  const value = useMemo<StudyLaunchContextType>(() => ({
    origin: state.origin,
    pendingCheckin: state.pendingCheckin,
    setOrigin,
    clearOrigin,
    setPendingCheckin,
    clearPendingCheckin,
  }), [state.origin, state.pendingCheckin, setOrigin, clearOrigin, setPendingCheckin, clearPendingCheckin]);

  return <StudyLaunchContext.Provider value={value}>{children}</StudyLaunchContext.Provider>;
};

export const useStudyLaunch = () => {
  const ctx = useContext(StudyLaunchContext);
  if (!ctx) throw new Error('useStudyLaunch deve ser usado dentro de StudyLaunchProvider');
  return ctx;
};
