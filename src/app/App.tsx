import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  initDB,
  saveSession,
  getAllSessions,
  deleteSession as dbDeleteSession,
  saveSolve,
  getSolvesBySession,
  deleteSolve as dbDeleteSolve,
  saveChallenge,
  getChallengesBySession,
  deleteChallenge,
} from '../storage/indexeddb';
import type { PuzzleType, SessionConfig, SessionData, SolveRecord, Penalty, TimerMode, Scramble } from '../types';
import type { ChallengeRecord, ChallengeSplit } from '../types/challenge';
import { generateScramble, getPuzzleName, PUZZLE_TYPES } from '../engines/scramble-engine';
import { computeStatistics, computeTotalsStats, formatTime } from '../engines/statistics-engine';
import { SessionBuilder } from '../components/sessions/SessionBuilder';
import { StatisticsPanel } from '../components/statistics/StatisticsPanel';
import { Drawer } from '../components/layout/Drawer';
import { ScrambleBoard } from '../components/scrambles/ScrambleBoard';
import { CubeLogo } from '../components/brand/CubeLogo';

const STORAGE_KEY = 'meowtimer.activeSessionId';
const THEME_KEY = 'meowtimer.theme';

type Theme = 'auros' | 'origin' | 'monopo';

const THEMES: { id: Theme; label: string }[] = [
  { id: 'auros', label: 'Auros' },
  { id: 'origin', label: 'Origin' },
  { id: 'monopo', label: 'Monopo' },
];

function uid() { return crypto.randomUUID(); }

function makeDefaultConfig(): SessionConfig {
  return {
    id: uid(),
    name: 'Daily 3x3 + 2x2',
    puzzles: ['3x3', '2x2'],
    attempts: [1, 1],
    mode: 'continuous',
    checkpointCount: 2,
    checkpointLabels: ['3x3', '2x2'],
    createdAt: Date.now(),
  };
}

function makeSessionFromConfig(config: SessionConfig): SessionData {
  return {
    id: config.id,
    name: config.name,
    config,
    scrambles: [],
    solved: [],
    checkpoints: [],
    currentAttemptIndex: 0,
    status: 'idle',
    startTime: null,
  };
}

function buildInterleavedPlan(config: SessionConfig): PuzzleType[] {
  const plan: PuzzleType[] = [];
  const max = Math.max(0, ...config.attempts);
  for (let round = 0; round < max; round++) {
    for (let p = 0; p < config.puzzles.length; p++) {
      const puzzle = config.puzzles[p];
      if (puzzle && round < (config.attempts[p] || 0)) plan.push(puzzle);
    }
  }
  return plan;
}

export default function App() {
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [dbLoading, setDbLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [solves, setSolves] = useState<SolveRecord[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRecord[]>([]);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionPuzzle, setNewSessionPuzzle] = useState<PuzzleType>('3x3');
  const [newSessionMode, setNewSessionMode] = useState<TimerMode>('continuous');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [sessionDrawerOpen, setSessionDrawerOpen] = useState(false);
  const [statsDrawerOpen, setStatsDrawerOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'origin' || saved === 'monopo' ? saved : 'auros';
    } catch {
      return 'auros';
    }
  });

  // timer
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const [manualEntry, setManualEntry] = useState('');
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdTimeoutRef = useRef<number | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  // runtime
  const [sessionStatus, setSessionStatus] = useState<'idle' | 'active' | 'complete'>('idle');
  const [currentAttemptIndex, setCurrentAttemptIndex] = useState(0);
  const [scrambles, setScrambles] = useState<Scramble[]>([]);
  const [challengeSplits, setChallengeSplits] = useState<ChallengeSplit[]>([]);
  const [challengePuzzleIndex, setChallengePuzzleIndex] = useState(0);
  const [lastChallenge, setLastChallenge] = useState<ChallengeRecord | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const activeSession = useMemo(() => sessions.find((s) => s.id === activeSessionId) || null, [sessions, activeSessionId]);
  const config = activeSession?.config || null;
  const isCombined = (config?.mode || 'individual') === 'continuous';
  const individualPlan = useMemo(() => (config ? buildInterleavedPlan(config) : []), [config]);
  const combinedPuzzles = useMemo(() => (config?.puzzles || []), [config]);
  const currentIndividualPuzzle = individualPlan[currentAttemptIndex] || config?.puzzles[0] || '3x3';
  const currentIndividualScramble = scrambles[currentAttemptIndex] || null;
  const nextChallengePuzzle = combinedPuzzles[challengePuzzleIndex] || null;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }, [theme]);

  const loadSolves = useCallback(async (sessionId: string | null) => {
    if (!sessionId) { setSolves([]); return; }
    setSolves(await getSolvesBySession(sessionId));
  }, []);
  const loadChallenges = useCallback(async (sessionId: string | null) => {
    if (!sessionId) { setChallenges([]); return; }
    setChallenges(await getChallengesBySession(sessionId));
  }, []);

  useEffect(() => {
    (async () => {
      setDbLoading(true);
      setDbError(null);
      try {
        await initDB();
        let loaded = await getAllSessions();
        if (loaded.length === 0) {
          const def = makeSessionFromConfig(makeDefaultConfig());
          await saveSession(def);
          loaded = [def];
        }
        loaded.sort((a, b) => (a.config.createdAt || 0) - (b.config.createdAt || 0));
        setSessions(loaded);
        const stored = localStorage.getItem(STORAGE_KEY);
        const first = loaded[0];
        if (!first) throw new Error('No sessions available');
        const nextId = (stored && loaded.some((s) => s.id === stored)) ? stored : first.id;
        setActiveSessionId(nextId);
      } catch (err) {
        console.error(err);
        setDbError(err instanceof Error ? err.message : 'Failed to initialize database.');
      } finally {
        setDbLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (activeSessionId) localStorage.setItem(STORAGE_KEY, activeSessionId);
    void loadSolves(activeSessionId);
    void loadChallenges(activeSessionId);
  }, [activeSessionId, loadSolves, loadChallenges]);

  useEffect(() => {
    if (!activeSession) return;
    setSessionStatus(activeSession.status || 'idle');
    setCurrentAttemptIndex(activeSession.currentAttemptIndex || 0);
    setScrambles(activeSession.scrambles || []);
    setNameDraft(activeSession.name);
    setEditingName(false);
    setIsRunning(false); setIsHolding(false); setIsReady(false); setElapsedMs(0);
    startRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setChallengeSplits([]);
    setChallengePuzzleIndex(0);
    setLastChallenge(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession?.id]);

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'complete' || !isCombined || challengeSplits.length > 0) return;
    const latest = challenges.at(-1);
    if (!latest) return;
    setChallengeSplits(latest.splits);
    setChallengePuzzleIndex(latest.splits.length);
    setLastChallenge(latest);
  }, [activeSession, isCombined, challenges, challengeSplits.length]);

  const persistSession = useCallback(async (updated: SessionData) => {
    await saveSession(updated);
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  const updateActiveConfig = useCallback(async (nextConfig: SessionConfig) => {
    if (!activeSession) return;
    const updated: SessionData = {
      ...activeSession,
      name: nextConfig.name,
      config: nextConfig,
      scrambles: [],
      currentAttemptIndex: 0,
      status: 'idle',
    };
    await persistSession(updated);
    setScrambles([]);
    setCurrentAttemptIndex(0);
    setSessionStatus('idle');
    setChallengeSplits([]);
    setChallengePuzzleIndex(0);
    setLastChallenge(null);
  }, [activeSession, persistSession]);

  const tick = useCallback(() => {
    if (startRef.current == null) return;
    setElapsedMs(performance.now() - startRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const stopRaf = () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); rafRef.current = null; };

  const beginTiming = useCallback(() => {
    if (startRef.current != null) return;
    startRef.current = performance.now();
    setElapsedMs(0);
    setIsRunning(true);
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const startTimer = useCallback(() => {
    if (!activeSession || sessionStatus !== 'active' || isRunning || isPaused) return;
    if (isCombined) {
      if (scrambles.length !== combinedPuzzles.length || combinedPuzzles.length === 0) return;
    } else {
      if (!currentIndividualScramble) return;
    }
    beginTiming();
  }, [activeSession, sessionStatus, isRunning, isPaused, isCombined, scrambles.length, combinedPuzzles.length, currentIndividualScramble, beginTiming]);

  const pauseTimer = useCallback(() => {
    if (!isRunning || isPaused || startRef.current == null) return;
    stopRaf();
    const currentElapsed = performance.now() - startRef.current;
    startRef.current = null;
    setElapsedMs(currentElapsed);
    setIsRunning(false);
    setIsPaused(true);
  }, [isRunning, isPaused]);

  const resumeTimer = useCallback(() => {
    if (!isPaused) return;
    startRef.current = performance.now() - elapsedMs;
    setIsPaused(false);
    setIsRunning(true);
    rafRef.current = requestAnimationFrame(tick);
  }, [isPaused, elapsedMs, tick]);

  const finishIndividualSolve = useCallback(async (finalMs: number, penalty: Penalty = 'none') => {
    if (!activeSession || !config || isCombined) return;
    const scramble = scrambles[currentAttemptIndex];
    if (!scramble) return;
    const rawTime = Math.max(0, Math.round(finalMs));
    const record: SolveRecord = {
      id: uid(), sessionId: activeSession.id, puzzle: scramble.puzzle,
      scrambleId: scramble.id, scrambleNotation: scramble.notation,
      time: rawTime, rawTime, timestamp: Date.now(), penalty, isCompleted: true,
    };
    await saveSolve(record);
    const nextIndex = currentAttemptIndex + 1;
    const done = nextIndex >= individualPlan.length;
    const updated: SessionData = { ...activeSession, scrambles, currentAttemptIndex: done ? currentAttemptIndex : nextIndex, status: done ? 'complete' : 'active' };
    await persistSession(updated);
    setSolves((prev) => [...prev, record]);
    setCurrentAttemptIndex(updated.currentAttemptIndex);
    setSessionStatus(updated.status);
  }, [activeSession, config, isCombined, scrambles, currentAttemptIndex, individualPlan.length, persistSession]);

  const recordChallengeSplitOrStop = useCallback(async () => {
    if (!activeSession || !config || !isCombined || !isRunning || startRef.current == null) return;
    const now = performance.now();
    const cumulativeMs = Math.max(0, Math.round(now - startRef.current));
    const puzzleIndex = challengePuzzleIndex;
    const puzzle = combinedPuzzles[puzzleIndex];
    const scramble = scrambles[puzzleIndex];
    if (!puzzle || !scramble) return;
    const prevCumulative = (() => {
      const lastSplit = challengeSplits[challengeSplits.length - 1];
      return lastSplit ? lastSplit.cumulativeMs : 0;
    })();
    const splitMs = Math.max(0, cumulativeMs - prevCumulative);
    const split: ChallengeSplit = {
      puzzle,
      scrambleId: scramble.id,
      scrambleNotation: scramble.notation,
      splitMs,
      cumulativeMs,
    };
    const nextSplits = [...challengeSplits, split];
    setChallengeSplits(nextSplits);
    setChallengePuzzleIndex(puzzleIndex + 1);

    const isLast = puzzleIndex + 1 >= combinedPuzzles.length;
    if (isLast) {
      stopRaf();
      startRef.current = null;
      setIsRunning(false);
      setElapsedMs(cumulativeMs);
      const record: ChallengeRecord = {
        id: uid(),
        sessionId: activeSession.id,
        sessionName: activeSession.name,
        puzzles: [...combinedPuzzles],
        scrambles: scrambles.map(s => ({ puzzle: s.puzzle, notation: s.notation, id: s.id })),
        splits: nextSplits,
        totalMs: cumulativeMs,
        timestamp: Date.now(),
      };
      await saveChallenge(record);
      setChallenges((prev) => [...prev, record]);
      setLastChallenge(record);
      const updated: SessionData = { ...activeSession, status: 'complete', currentAttemptIndex: 0, scrambles };
      await persistSession(updated);
      setSessionStatus('complete');
    }
  }, [activeSession, config, isCombined, isRunning, challengePuzzleIndex, combinedPuzzles, scrambles, challengeSplits, persistSession]);

  const stopIndividualTimer = useCallback(async () => {
    if (!isRunning || startRef.current == null || isCombined) return;
    stopRaf();
    const finalMs = performance.now() - startRef.current;
    startRef.current = null;
    setIsRunning(false);
    setElapsedMs(finalMs);
    await finishIndividualSolve(finalMs, 'none');
  }, [isRunning, isCombined, finishIndividualSolve]);

  // keyboard
  useEffect(() => {
    const isTypingTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || (el as any).isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (showNewSessionModal || sessionDrawerOpen || statsDrawerOpen) return;
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat || isPaused) return;
        if (isRunning) {
          if (isCombined) void recordChallengeSplitOrStop();
          else void stopIndividualTimer();
          return;
        }
        const canStart = sessionStatus === 'active'
          ? (isCombined ? (scrambles.length === combinedPuzzles.length && combinedPuzzles.length > 0) : !!currentIndividualScramble)
          : (!!activeSession && !isGenerating);
        if (canStart) {
          setIsHolding(true);
          setIsReady(false);
          if (holdTimeoutRef.current) window.clearTimeout(holdTimeoutRef.current);
          holdTimeoutRef.current = window.setTimeout(() => setIsReady(true), 200);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (showNewSessionModal || sessionDrawerOpen || statsDrawerOpen) return;
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        const wasReady = isReady;
        setIsHolding(false);
        setIsReady(false);
        if (holdTimeoutRef.current) { window.clearTimeout(holdTimeoutRef.current); holdTimeoutRef.current = null; }
        if (!wasReady || isPaused || isRunning) return;
        if (sessionStatus === 'active') {
          startTimer();
        } else if (activeSession && !isGenerating) {
          void handlePrimary();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, [isRunning, isPaused, isReady, sessionStatus, isCombined, scrambles.length, combinedPuzzles.length, currentIndividualScramble, activeSession, isGenerating, startTimer, recordChallengeSplitOrStop, stopIndividualTimer, showNewSessionModal, sessionDrawerOpen, statsDrawerOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (showNewSessionModal) { setShowNewSessionModal(false); return; }
      if (sessionDrawerOpen) { setSessionDrawerOpen(false); return; }
      if (statsDrawerOpen) { setStatsDrawerOpen(false); return; }
      if (focusMode) setFocusMode(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewSessionModal, sessionDrawerOpen, statsDrawerOpen, focusMode]);

  useEffect(() => {
    const open = showNewSessionModal || sessionDrawerOpen || statsDrawerOpen;
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [showNewSessionModal, sessionDrawerOpen, statsDrawerOpen]);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (holdTimeoutRef.current) window.clearTimeout(holdTimeoutRef.current);
    if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
  }, []);

  const handleCopyScramble = useCallback(async (id: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiedId(id);
      if (copyTimeoutRef.current) window.clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = window.setTimeout(() => setCopiedId(null), 1400);
    } catch {}
  }, []);

  const handleCreateSession = async () => {
    const name = newSessionName.trim() || `Session ${sessions.length + 1}`;
    const newConfig: SessionConfig = {
      id: uid(),
      name,
      puzzles: [newSessionPuzzle],
      attempts: [5],
      mode: newSessionMode,
      checkpointCount: 1,
      checkpointLabels: ['Solve'],
      createdAt: Date.now(),
    };
    const session = makeSessionFromConfig(newConfig);
    await saveSession(session);
    setSessions((prev) => [...prev, session]);
    setActiveSessionId(session.id);
    setShowNewSessionModal(false);
    setNewSessionName('');
    setNewSessionPuzzle('3x3');
  };

  const handleDeleteSession = async (id: string) => {
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    if (!window.confirm(`Delete session "${target.name}"? This cannot be undone.`)) return;
    await dbDeleteSession(id);
    const remaining = sessions.filter((s) => s.id !== id);
    setSessions(remaining);
    if (activeSessionId === id) {
      const next = remaining[0]?.id ?? null;
      setActiveSessionId(next);
      if (!next) {
        const def = makeSessionFromConfig(makeDefaultConfig());
        await saveSession(def);
        setSessions([def]);
        setActiveSessionId(def.id);
      }
    }
  };

  const handleRenameSession = async () => {
    if (!activeSession) return;
    const name = nameDraft.trim();
    if (!name) { setNameDraft(activeSession.name); setEditingName(false); return; }
    const updated = { ...activeSession, name, config: { ...activeSession.config, name } };
    await persistSession(updated);
    setEditingName(false);
  };

  const handleDuplicateSession = async () => {
    if (!activeSession) return;
    const copyId = uid();
    const configCopy = { ...activeSession.config, id: copyId, name: `${activeSession.config.name} (Copy)`, createdAt: Date.now() };
    const copy = { ...activeSession, id: copyId, name: configCopy.name, config: configCopy, scrambles: [], solved: [], checkpoints: [], currentAttemptIndex: 0, status: 'idle' as const, startTime: null };
    await saveSession(copy);
    setSessions((prev) => [...prev, copy]);
    setActiveSessionId(copy.id);
  };

  const handleGenerateScrambles = async () => {
    if (!activeSession || !config || sessionStatus === 'active' || isRunning) return;
    setGenError(null);
    setIsGenerating(true);
    try {
      const puzzles = isCombined ? config.puzzles : buildInterleavedPlan(config);
      if (puzzles.length === 0) { setGenError('Add at least one puzzle.'); return; }
      const out: Scramble[] = [];
      for (const p of puzzles) out.push(await generateScramble(p));
      const updated = { ...activeSession, scrambles: out, currentAttemptIndex: 0, status: 'idle' as const };
      await persistSession(updated);
      setScrambles(out);
      setCurrentAttemptIndex(0);
      setSessionStatus('idle');
      setChallengeSplits([]);
      setChallengePuzzleIndex(0);
      setLastChallenge(null);
    } catch (e: any) {
      console.error(e);
      setGenError(e?.message || 'Failed to generate scrambles.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartSession = async (autoStart = false) => {
    if (!activeSession || !config) return;
    const puzzles = isCombined ? config.puzzles : buildInterleavedPlan(config);
    if (puzzles.length === 0) { setGenError('Add at least one puzzle.'); return; }
    let nextScrambles = scrambles;
    const needed = puzzles.length;
    const needNew = nextScrambles.length !== needed || sessionStatus === 'complete';
    if (needNew) {
      setGenError(null);
      setIsGenerating(true);
      try {
        const out: Scramble[] = [];
        for (const p of puzzles) out.push(await generateScramble(p));
        nextScrambles = out;
        setScrambles(out);
      } catch (e: any) {
        setGenError(e?.message || 'Failed to generate scrambles.');
        setIsGenerating(false);
        return;
      }
      setIsGenerating(false);
    }
    const updated = { ...activeSession, scrambles: nextScrambles, currentAttemptIndex: 0, status: 'active' as const };
    await persistSession(updated);
    setCurrentAttemptIndex(0);
    setSessionStatus('active');
    setElapsedMs(0);
    setChallengeSplits([]);
    setChallengePuzzleIndex(0);
    setLastChallenge(null);
    if (autoStart) beginTiming();
  };

  const handleResetSession = async () => {
    if (!activeSession) return;
    stopRaf();
    startRef.current = null;
    setIsRunning(false);
    setIsHolding(false);
    setIsReady(false);
    setElapsedMs(0);
    const updated = { ...activeSession, currentAttemptIndex: 0, status: 'idle' as const };
    await persistSession(updated);
    setCurrentAttemptIndex(0);
    setSessionStatus('idle');
    setChallengeSplits([]);
    setChallengePuzzleIndex(0);
  };

  const handleResetTimer = () => {
    stopRaf();
    startRef.current = null;
    if (holdTimeoutRef.current) { window.clearTimeout(holdTimeoutRef.current); holdTimeoutRef.current = null; }
    setIsRunning(false);
    setIsHolding(false);
    setIsReady(false);
    setElapsedMs(0);
    setChallengeSplits([]);
    setChallengePuzzleIndex(0);
  };

  const handleManualAdd = async () => {
    if (!activeSession || !config || isCombined || sessionStatus !== 'active' || !currentIndividualScramble) return;
    const raw = manualEntry.trim().replace(',', '.');
    let ms = NaN;
    if (raw.includes(':')) { const [m, s] = raw.split(':'); ms = (Number(m) * 60 + Number(s)) * 1000; }
    else { ms = Number(raw) * 1000; }
    if (!Number.isFinite(ms) || ms <= 0) return;
    setManualEntry('');
    await finishIndividualSolve(ms, 'none');
  };

  const handlePenalty = async (solveId: string, penalty: Penalty) => {
    const target = solves.find((s) => s.id === solveId);
    if (!target) return;
    const updated = { ...target, penalty };
    await saveSolve(updated);
    setSolves((prev) => prev.map((s) => (s.id === solveId ? updated : s)));
  };

  const handleDeleteLastSolve = async () => {
    if (!activeSession || solves.length === 0) return;
    const last = solves[solves.length - 1];
    if (!last) return;
    await dbDeleteSolve(last.id);
    setSolves((prev) => prev.slice(0, -1));
    const newIndex = Math.max(0, currentAttemptIndex - (sessionStatus === 'complete' ? 0 : 1));
    const updated = { ...activeSession, currentAttemptIndex: newIndex, status: 'active' as const };
    await persistSession(updated);
    setCurrentAttemptIndex(newIndex);
    setSessionStatus('active');
  };

  const handleDeleteChallenge = async (id: string) => {
    await deleteChallenge(id);
    setChallenges((prev) => prev.filter((c) => c.id !== id));
    if (lastChallenge?.id === id) setLastChallenge(null);
  };

  const displayTime = () => (elapsedMs > 0 || isRunning) ? formatTime(elapsedMs) : '0.00';
  const timerColor = isReady ? 'var(--accent-2)' : isHolding ? 'var(--accent)' : undefined;
  const bestCombined = challenges.length ? Math.min(...challenges.map(c => c.totalMs)) : null;
  const recentCombined = [...challenges].slice(-5).reverse();
  const leaderboard = [...challenges].sort((a, b) => a.totalMs - b.totalMs).slice(0, 10);
  const challengeStats = computeTotalsStats(challenges.map(c => c.totalMs));
  const individualStats = useMemo(() => computeStatistics(solves), [solves]);

  const attemptNumber = sessionStatus === 'complete'
    ? Math.max(individualPlan.length, 1)
    : Math.min(currentAttemptIndex + 1, Math.max(individualPlan.length, 1));
  const individualCompleted = sessionStatus === 'complete'
    ? individualPlan.length
    : Math.min(currentAttemptIndex, individualPlan.length);
  const individualProgressPct = individualPlan.length ? Math.round((individualCompleted / individualPlan.length) * 100) : 0;

  const summaryItems = isCombined
    ? [
      { label: 'Best', value: formatTime(challengeStats.bestSingle) },
      { label: 'Current', value: formatTime(challengeStats.currentSingle) },
      { label: 'Mean', value: formatTime(challengeStats.mean) },
      { label: 'Ao5', value: formatTime(challengeStats.ao5) },
      { label: 'Runs', value: String(challengeStats.count) },
    ]
    : [
      { label: 'Best', value: formatTime(individualStats.bestSingle) },
      { label: 'Current', value: formatTime(individualStats.currentSingle) },
      { label: 'Mean', value: formatTime(individualStats.sessionMean) },
      { label: 'Ao5', value: formatTime(individualStats.ao5) },
      { label: 'Solves', value: String(individualStats.totalSolves) },
    ];

  const lastChallengeStep = isCombined && challengePuzzleIndex + 1 >= combinedPuzzles.length;
  const primaryLabel = isRunning
    ? (isCombined ? (lastChallengeStep ? 'Stop · final' : 'Split') : 'Stop')
    : sessionStatus === 'idle' ? 'Start session'
      : sessionStatus === 'complete' ? 'Start new round'
        : 'Start';
  const primaryDisabled = !activeSession || isGenerating
    || (isCombined ? combinedPuzzles.length === 0 : individualPlan.length === 0)
    || (sessionStatus === 'active' && !isRunning && (isCombined ? scrambles.length !== combinedPuzzles.length : !currentIndividualScramble));

  useEffect(() => {
    if (!activeSession || isGenerating || sessionStatus !== 'idle' || scrambles.length > 0) return;
    const hasPuzzles = isCombined ? combinedPuzzles.length > 0 : individualPlan.length > 0;
    if (hasPuzzles) {
      void handleGenerateScrambles();
    }
  }, [activeSession?.id, isCombined, combinedPuzzles.length, individualPlan.length, scrambles.length, sessionStatus, isGenerating]);

  const handlePrimary = () => {
    if (!activeSession || primaryDisabled) return;
    if (isRunning) {
      if (isCombined) void recordChallengeSplitOrStop();
      else void stopIndividualTimer();
      return;
    }
    if (sessionStatus !== 'active') { void handleStartSession(true); return; }
    startTimer();
  };

  const statusLabel = isGenerating
    ? 'Generating scrambles'
    : isRunning
      ? (isCombined
        ? `Solving ${Math.min(challengePuzzleIndex + 1, combinedPuzzles.length)} of ${combinedPuzzles.length}${nextChallengePuzzle ? ` · ${getPuzzleName(nextChallengePuzzle)}` : ''}`
        : `Attempt ${attemptNumber} of ${individualPlan.length} · ${getPuzzleName(currentIndividualPuzzle)}`)
      : isReady ? 'Ready'
        : isHolding ? 'Hold'
          : sessionStatus === 'complete' ? 'Complete'
            : sessionStatus === 'active' ? 'Armed'
              : 'Idle';

  const timerHint = isRunning
    ? (isCombined
      ? (lastChallengeStep ? 'Space stops the timer and records the final split' : 'Space records a split and advances')
      : 'Space stops and records the solve')
    : isReady ? 'Release Space to start'
      : isHolding ? 'Keep holding…'
        : sessionStatus === 'active' ? 'Hold Space to ready, release to start · or tap Start'
          : sessionStatus === 'complete' ? 'Start a new round to generate fresh scrambles'
            : 'Start the session to generate scrambles';

  const openSessionDrawer = () => { setStatsDrawerOpen(false); setSessionDrawerOpen(true); };
  const openStatsDrawer = () => { setSessionDrawerOpen(false); setStatsDrawerOpen(true); };
  const enterFocusMode = () => { setSessionDrawerOpen(false); setStatsDrawerOpen(false); setFocusMode(true); };

  return (
    <div className="app-bg">
      <div className="app-shell min-h-screen flex flex-col text-[var(--fg-strong)]">
        {!focusMode && (
          <header className="site-header sticky top-0 z-30">
            <div className="mx-auto w-full max-w-[1120px] px-3 sm:px-4 py-2 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="brand-mark w-7 h-7 flex items-center justify-center shrink-0">
                  <CubeLogo className="w-5 h-5" />
                </div>
                <div className="leading-tight min-w-0">
                  <div className="text-[15px] truncate">MeowTimer</div>
                  <div className="hidden sm:block text-[9px] uppercase tracking-[0.18em] muted">multi-puzzle speedcubing</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <select
                  className="select"
                  style={{ width: 'auto', maxWidth: 190 }}
                  value={activeSessionId ?? ''}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                  disabled={sessions.length === 0}
                  aria-label="Active session"
                  title="Active session"
                >
                  {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button className="btn btn-primary btn-sm" onClick={() => setShowNewSessionModal(true)} title="New session">+ New</button>
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as Theme)}
                  aria-label="Theme"
                  title="Theme"
                >
                  {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
                <button className="btn btn-ghost btn-sm flex items-center gap-1.5" onClick={openSessionDrawer} title="Sessions and setup">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  <span className="hidden sm:inline">Setup</span>
                </button>
                <button className="btn btn-ghost btn-sm flex items-center gap-1.5" onClick={enterFocusMode} title="Focus mode">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                    <path d="M16 3h3a2 2 0 0 1 2 2v3" />
                    <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
                    <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                  </svg>
                  <span className="hidden sm:inline">Focus</span>
                </button>
              </div>
            </div>
          </header>
        )}

        {focusMode && (
          <button className="focus-exit btn btn-sm fixed top-3 right-3 z-40" onClick={() => setFocusMode(false)} title="Exit focus (Esc)">
            Exit focus · Esc
          </button>
        )}

        <main className={`flex-1 w-full ${focusMode ? 'pt-10' : 'pt-6'} pb-16`}>
          <div className="mx-auto w-full max-w-[1120px] px-4 space-y-6 md:space-y-8">
            {dbError ? (
              <div className="panel glass text-center space-y-3">
                <h2 className="text-lg text-[var(--accent)]">Database Error</h2>
                <p className="text-sm muted">{dbError}</p>
                <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
              </div>
            ) : dbLoading ? (
              <div className="text-center muted py-16">Loading sessions…</div>
            ) : !activeSession ? (
              <div className="text-center muted py-16">No sessions yet.</div>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-[0.18em] muted">{isCombined ? 'Combined challenge' : 'Individual solve'}</div>
                    <h1 className="text-xl md:text-2xl truncate" style={{ letterSpacing: '-0.02em' }}>{activeSession.name}</h1>
                    <div className="text-xs muted mt-0.5 truncate">
                      {(config?.puzzles || []).map(getPuzzleName).join(' → ') || 'No puzzles configured'}
                    </div>
                  </div>
                  {!focusMode && (
                    <div className="flex items-center gap-2">
                      <button className="btn btn-sm" onClick={openStatsDrawer}>Results</button>
                      <button className="btn btn-sm" onClick={openSessionDrawer}>Setup</button>
                    </div>
                  )}
                </div>

                <section className="space-y-2" aria-label="Scrambles">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[10px] uppercase tracking-[0.16em] muted">
                      {isCombined ? 'Scrambles · in solving order' : 'Scramble'}
                    </h2>
                    {!focusMode && (
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleGenerateScrambles()}
                        disabled={isGenerating || !activeSession || sessionStatus === 'active' || isRunning}
                        title={sessionStatus === 'active' ? 'Reset the challenge before regenerating' : 'Generate new scrambles'}
                      >
                        {isGenerating ? 'Generating…' : 'Regenerate'}
                      </button>
                    )}
                  </div>
                  {genError && <div className="text-sm text-[var(--danger)]">{genError}</div>}
                  <ScrambleBoard
                    isCombined={isCombined}
                    puzzles={combinedPuzzles}
                    scrambles={scrambles}
                    splits={challengeSplits}
                    sessionStatus={sessionStatus}
                    challengePuzzleIndex={challengePuzzleIndex}
                    currentIndividualPuzzle={currentIndividualPuzzle}
                    currentIndividualScramble={currentIndividualScramble}
                    attemptNumber={attemptNumber}
                    attemptTotal={individualPlan.length}
                    copiedId={copiedId}
                    onCopy={(id, text) => void handleCopyScramble(id, text)}
                  />
                </section>

                <section className="timer-stage text-center" aria-label="Timer">
                  <div className="text-[10px] uppercase tracking-[0.18em] muted min-h-[1rem]">{isPaused ? 'PAUSED' : statusLabel}</div>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="Timer surface"
                    onPointerDown={(e) => {
                      pointerStartRef.current = { x: e.clientX, y: e.clientY };
                    }}
                    onPointerUp={(e) => {
                      if (!pointerStartRef.current) return;
                      const dx = Math.abs(e.clientX - pointerStartRef.current.x);
                      const dy = Math.abs(e.clientY - pointerStartRef.current.y);
                      pointerStartRef.current = null;
                      if (dx > 10 || dy > 10 || isPaused) return;
                      if (isRunning) {
                        if (isCombined) void recordCombinedSplit();
                        else void stopIndividualTimer();
                      } else if (!primaryDisabled) {
                        void handlePrimary();
                      }
                    }}
                    className="timer-display my-1 select-none touch-manipulation cursor-pointer"
                    style={{ fontSize: 'clamp(4rem, 18vw, 10.5rem)', color: timerColor }}
                  >
                    {displayTime()}
                  </div>
                  <div className="timer-hint">{isPaused ? 'Paused — tap Resume to continue' : timerHint}</div>
                  <div className="mt-5 flex items-center justify-center gap-2 flex-wrap">
                    <button className="btn btn-cta btn-lg" onClick={handlePrimary} disabled={primaryDisabled || isPaused}>{primaryLabel}</button>
                    {isRunning && (
                      <button className="btn btn-ghost btn-sm" onClick={pauseTimer}>Pause</button>
                    )}
                    {isPaused && (
                      <button className="btn btn-cta btn-sm" onClick={resumeTimer}>Resume</button>
                    )}
                    {!focusMode && (
                      <>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setIsPaused(false); handleResetTimer(); }}>Reset timer</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setIsPaused(false); void handleResetSession(); }}>Reset challenge</button>
                      </>
                    )}
                  </div>
                </section>

                <section className="space-y-2" aria-label="Progress">
                  {isCombined ? (
                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                      {combinedPuzzles.map((puzzle, i) => {
                        const split = challengeSplits[i];
                        const isActive = sessionStatus === 'active' && !split && challengePuzzleIndex === i;
                        return (
                          <React.Fragment key={`${puzzle}-${i}`}>
                            <span className={`step-chip ${isActive ? 'is-active' : ''} ${split ? 'is-done' : ''}`}>
                              <span className="idx">{i + 1}</span>
                              <span>{getPuzzleName(puzzle)}</span>
                              {split && <span className="split">{formatTime(split.splitMs)}</span>}
                            </span>
                            {i < combinedPuzzles.length - 1 && <span className="text-[var(--fg-muted)] text-xs">→</span>}
                          </React.Fragment>
                        );
                      })}
                      {combinedPuzzles.length === 0 && <span className="text-sm muted">No puzzles configured.</span>}
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 max-w-md mx-auto">
                      <div className="progress-track flex-1">
                        <div className="progress-fill" style={{ width: `${individualProgressPct}%` }} />
                      </div>
                      <span className="text-[11px] tabular text-[var(--fg-muted)] whitespace-nowrap">
                        {individualCompleted} / {individualPlan.length || 0} · {getPuzzleName(currentIndividualPuzzle)}
                      </span>
                    </div>
                  )}
                </section>

                {!focusMode && (
                  <section className="border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex items-center justify-center gap-x-8 gap-y-3 flex-wrap">
                      {summaryItems.map((metric) => (
                        <div key={metric.label} className="stat-inline text-center">
                          <div className="label">{metric.label}</div>
                          <div className="value">{metric.value}</div>
                        </div>
                      ))}
                    </div>
                    <div className="text-center mt-3">
                      <button className="text-[10px] uppercase tracking-[0.14em] text-[var(--fg-muted)] hover:text-[var(--fg-strong)]" onClick={openStatsDrawer}>
                        Detailed statistics →
                      </button>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <Drawer open={sessionDrawerOpen} title="Sessions & setup" onClose={() => setSessionDrawerOpen(false)}>
        {activeSession && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] uppercase tracking-[0.16em] muted">Sessions</h3>
                <span className="text-xs muted">{sessions.length}</span>
              </div>
              <div className="space-y-1">
                {sessions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setActiveSessionId(s.id)}
                    className={`w-full text-left px-3 py-2 rounded-[var(--radius-control)] border transition-colors ${s.id === activeSessionId ? 'border-[var(--accent-2-border)] bg-[var(--accent-2-soft)]' : 'border-transparent hover:bg-[var(--surface-hover)]'}`}
                  >
                    <div className="text-sm truncate text-[var(--fg-strong)]">{s.name}</div>
                    <div className="text-[11px] muted truncate mt-0.5">
                      {s.config.mode === 'continuous' ? 'Combined' : 'Individual'} · {(s.config.puzzles || []).map(getPuzzleName).join(', ')}
                    </div>
                  </button>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <button className="btn btn-sm btn-primary" onClick={() => setShowNewSessionModal(true)}>+ New session</button>
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-3">
              <h3 className="text-[10px] uppercase tracking-[0.16em] muted">Active session</h3>
              {editingName ? (
                <div className="flex gap-2">
                  <input
                    className="input"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') void handleRenameSession(); if (e.key === 'Escape') { setEditingName(false); setNameDraft(activeSession.name); } }}
                  />
                  <button className="btn btn-primary btn-sm" onClick={() => void handleRenameSession()}>Save</button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-medium truncate text-[var(--fg-strong)]">{activeSession.name}</div>
                  <button className="btn btn-ghost btn-sm" onClick={() => { setEditingName(true); setNameDraft(activeSession.name); }}>Rename</button>
                </div>
              )}
              <div className="flex gap-2 flex-wrap">
                <button className="btn btn-sm" onClick={() => void handleDuplicateSession()}>Duplicate</button>
                <button className="btn btn-sm btn-danger" onClick={() => void handleDeleteSession(activeSession.id)}>Delete</button>
              </div>
              <div className="space-y-2">
                <span className="text-xs muted">Mode</span>
                <div className="seg">
                  <button
                    className={`seg-btn ${!isCombined ? 'is-active' : ''}`}
                    disabled={sessionStatus === 'active' || isRunning}
                    onClick={() => void updateActiveConfig({ ...activeSession.config, mode: 'individual' })}
                  >
                    Individual
                  </button>
                  <button
                    className={`seg-btn ${isCombined ? 'is-active' : ''}`}
                    disabled={sessionStatus === 'active' || isRunning}
                    onClick={() => void updateActiveConfig({ ...activeSession.config, mode: 'continuous' })}
                  >
                    Combined
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-4">
              <SessionBuilder
                config={activeSession.config}
                onChange={(next) => void updateActiveConfig(next)}
                disabled={sessionStatus === 'active' || isRunning}
              />
            </div>
          </>
        )}
      </Drawer>

      <Drawer open={statsDrawerOpen} title={isCombined ? 'Results & history' : 'Statistics & history'} onClose={() => setStatsDrawerOpen(false)}>
        {isCombined ? (
          <>
            <div>
              <h3 className="text-[10px] uppercase tracking-[0.16em] muted">Combined results</h3>
              <p className="text-xs muted mt-1">Best combined: <span className="tabular text-[var(--fg-strong)]">{bestCombined !== null ? formatTime(bestCombined) : '-'}</span></p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Challenge metrics</h3>
                <span className="text-xs muted">{challengeStats.count} results</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Current', value: challengeStats.currentSingle },
                  { label: 'Best', value: challengeStats.bestSingle },
                  { label: 'Mo3', value: challengeStats.mo3 },
                  { label: 'Best Mo3', value: challengeStats.bestMo3 },
                  { label: 'Ao5', value: challengeStats.ao5 },
                  { label: 'Best Ao5', value: challengeStats.bestAo5 },
                  { label: 'Ao12', value: challengeStats.ao12 },
                  { label: 'Best Ao12', value: challengeStats.bestAo12 },
                  { label: 'Mean', value: challengeStats.mean },
                ].map((m) => (
                  <div key={m.label} className="rounded-[var(--radius-control)] border border-[var(--border)] surface-soft p-3">
                    <div className="text-[9px] uppercase tracking-[0.12em] muted">{m.label}</div>
                    <div className="tabular text-[15px] font-medium text-[var(--accent)] mt-1">{formatTime(m.value)}</div>
                  </div>
                ))}
              </div>
            </div>

            {lastChallenge && (
              <div className="rounded-[var(--radius-card)] p-4 border border-[var(--accent-2-border)] bg-[var(--accent-2-soft)] space-y-2">
                <div className="text-[10px] uppercase tracking-[0.16em] text-[var(--accent-2)]">Last challenge</div>
                <div className="text-2xl tabular font-medium text-[var(--accent)]">{formatTime(lastChallenge.totalMs)}</div>
                <div className="space-y-1">
                  {lastChallenge.splits.map((sp, i) => (
                    <div key={i} className="flex justify-between text-xs gap-2">
                      <span className="muted">{i + 1}. {getPuzzleName(sp.puzzle)}</span>
                      <span className="font-mono">{formatTime(sp.splitMs)} <span className="muted">({formatTime(sp.cumulativeMs)})</span></span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-[var(--border)] pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Leaderboard</h3>
                <span className="text-xs muted">Top {Math.min(leaderboard.length, 10)}</span>
              </div>
              {leaderboard.length === 0 ? <div className="text-sm muted">No completed challenges yet.</div> : (
                <div className="space-y-1.5">
                  {leaderboard.map((c, i) => (
                    <div key={c.id} className={`flex items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 border ${i === 0 ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--surface-2)]'}`}>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-5 text-xs tabular ${i === 0 ? 'text-[var(--accent)]' : 'muted'}`}>#{i + 1}</span>
                        <div className="min-w-0">
                          <div className="tabular text-sm font-medium text-[var(--fg-strong)]">{formatTime(c.totalMs)}</div>
                          <div className="text-[11px] muted truncate">{c.puzzles.map(getPuzzleName).join(' + ')}</div>
                        </div>
                      </div>
                      <div className="text-[11px] muted whitespace-nowrap">{new Date(c.timestamp).toLocaleDateString()}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Recent</h3>
                <span className="text-xs muted">{challenges.length}</span>
              </div>
              {recentCombined.length === 0 ? <div className="text-sm muted">No completed challenges yet.</div> : (
                <div className="space-y-2">
                  {recentCombined.map((c) => (
                    <div key={c.id} className="rounded-[var(--radius-card)] border border-[var(--border)] p-3 bg-[var(--surface-2)]">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="tabular font-medium text-[var(--fg-strong)]">{formatTime(c.totalMs)}</div>
                          <div className="text-xs muted">{new Date(c.timestamp).toLocaleString()}</div>
                        </div>
                        <button className="btn btn-ghost btn-sm" onClick={() => void handleDeleteChallenge(c.id)}>Delete</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Challenge history</h3>
                <span className="text-xs muted">{challenges.length} completed</span>
              </div>
              {challenges.length === 0 ? <div className="text-sm muted">No combined challenges completed yet.</div> : (
                <div className="overflow-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left border-b border-[var(--border)]">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-2">Date</th>
                        <th className="py-2 pr-2">Puzzles</th>
                        <th className="py-2 pr-2">Splits</th>
                        <th className="py-2 pr-2">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...challenges].reverse().map((c, i) => (
                        <tr key={c.id} className="border-b border-[var(--border-subtle)] align-top">
                          <td className="py-2 pr-2 muted">{challenges.length - i}</td>
                          <td className="py-2 pr-2 muted whitespace-nowrap">{new Date(c.timestamp).toLocaleDateString()}</td>
                          <td className="py-2 pr-2">{c.puzzles.map(getPuzzleName).join(' → ')}</td>
                          <td className="py-2 pr-2 font-mono text-xs">
                            {c.splits.map((sp, j) => <span key={j} className="inline-block mr-2">{getPuzzleName(sp.puzzle)}: {formatTime(sp.splitMs)}</span>)}
                          </td>
                          <td className="py-2 pr-2 font-mono font-medium">{formatTime(c.totalMs)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <StatisticsPanel solves={solves} />

            <div className="border-t border-[var(--border)] pt-4 space-y-2">
              <h3 className="text-sm font-medium">Log a solve</h3>
              <div className="flex gap-2">
                <input
                  className="input"
                  placeholder="Seconds (e.g. 12.34)"
                  value={manualEntry}
                  onChange={(e) => setManualEntry(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void handleManualAdd(); }}
                  disabled={sessionStatus !== 'active' || !currentIndividualScramble}
                />
                <button className="btn" onClick={() => void handleManualAdd()} disabled={sessionStatus !== 'active' || !currentIndividualScramble}>Add</button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button className="btn btn-sm" onClick={() => void handleDeleteLastSolve()} disabled={solves.length === 0}>Delete last solve</button>
                {sessionStatus === 'complete' && <span className="text-sm text-[var(--accent-2)]">Session complete.</span>}
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Best solves</h3>
                <span className="text-xs muted">Top 10</span>
              </div>
              {solves.filter(s => s.penalty !== 'dnf').length === 0 ? <div className="text-sm muted">No solves yet.</div> : (
                <div className="space-y-1.5">
                  {[...solves].filter(s => s.penalty !== 'dnf').map(s => ({ ...s, effective: (s.rawTime ?? s.time) + (s.penalty === '+2' ? 2000 : 0) })).sort((a, b) => a.effective - b.effective).slice(0, 10).map((s, i) => (
                    <div key={s.id} className={`flex items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 border ${i === 0 ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--surface-2)]'}`}>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-5 text-xs tabular ${i === 0 ? 'text-[var(--accent)]' : 'muted'}`}>#{i + 1}</span>
                        <div className="min-w-0">
                          <div className="tabular text-sm font-medium text-[var(--fg-strong)]">{formatTime(s.effective)}</div>
                          <div className="text-[11px] muted truncate">{getPuzzleName(s.puzzle)}{s.penalty === '+2' ? ' (+2)' : ''}</div>
                        </div>
                      </div>
                      <div className="text-[11px] muted whitespace-nowrap">{new Date(s.timestamp).toLocaleDateString()}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Solve history</h3>
                <span className="text-xs muted">{solves.length} total</span>
              </div>
              {solves.length === 0 ? (
                <div className="text-sm muted">No solves yet.</div>
              ) : (
                <div className="overflow-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left border-b border-[var(--border)]">
                        <th className="py-2 pr-2">#</th>
                        <th className="py-2 pr-2">Puzzle</th>
                        <th className="py-2 pr-2">Time</th>
                        <th className="py-2 pr-2">Penalty</th>
                        <th className="py-2 pr-2">Scramble</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...solves].reverse().map((s, i) => {
                        const idx = solves.length - i;
                        const display = s.penalty === 'dnf' ? 'DNF' : formatTime((s.rawTime ?? s.time) + (s.penalty === '+2' ? 2000 : 0));
                        return (
                          <tr key={s.id} className="border-b border-[var(--border-subtle)] align-top">
                            <td className="py-2 pr-2 muted">{idx}</td>
                            <td className="py-2 pr-2">{getPuzzleName(s.puzzle)}</td>
                            <td className="py-2 pr-2 font-mono">{display}{s.penalty === '+2' ? <span className="text-xs muted"> (+2)</span> : ''}</td>
                            <td className="py-2 pr-2">
                              <div className="flex gap-1 flex-wrap">
                                <button className={`btn btn-sm ${s.penalty === 'none' ? 'btn-primary' : ''}`} onClick={() => void handlePenalty(s.id, 'none')}>OK</button>
                                <button className={`btn btn-sm ${s.penalty === '+2' ? 'btn-primary' : ''}`} onClick={() => void handlePenalty(s.id, '+2')}>+2</button>
                                <button className={`btn btn-sm ${s.penalty === 'dnf' ? 'btn-primary' : ''}`} onClick={() => void handlePenalty(s.id, 'dnf')}>DNF</button>
                              </div>
                            </td>
                            <td className="py-2 pr-2 font-mono text-xs muted max-w-[220px] truncate" title={s.scrambleNotation}>{s.scrambleNotation}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </Drawer>

      {showNewSessionModal && (
        <div className="modal-overlay fixed inset-0 flex items-center justify-center p-4 z-50" onClick={(e) => { if (e.target === e.currentTarget) setShowNewSessionModal(false); }}>
          <div className="panel glass w-full max-w-md space-y-4">
            <h2 className="text-lg">New session</h2>
            <label className="block space-y-1">
              <span className="text-sm muted">Name</span>
              <input className="input" value={newSessionName} onChange={(e) => setNewSessionName(e.target.value)} placeholder="My session" autoFocus />
            </label>
            <label className="block space-y-1">
              <span className="text-sm muted">Primary puzzle</span>
              <select className="select" value={newSessionPuzzle} onChange={(e) => setNewSessionPuzzle(e.target.value as PuzzleType)}>
                {PUZZLE_TYPES.map((p) => <option key={p} value={p}>{getPuzzleName(p)}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-sm muted">Mode</span>
              <select className="select" value={newSessionMode} onChange={(e) => setNewSessionMode(e.target.value as TimerMode)}>
                <option value="continuous">Combined Challenge (one timer, splits)</option>
                <option value="individual">Individual (one solve at a time)</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={() => setShowNewSessionModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => void handleCreateSession()}>Create</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
