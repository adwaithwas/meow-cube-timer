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
import { computeTotalsStats, formatTime } from '../engines/statistics-engine';
import { SessionBuilder } from '../components/sessions/SessionBuilder';
import { StatisticsPanel } from '../components/statistics/StatisticsPanel';

const STORAGE_KEY = 'meowtimer.activeSessionId';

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
      if (round < (config.attempts[p] || 0)) plan.push(config.puzzles[p]);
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
  const [dark, setDark] = useState(() => localStorage.getItem('meowtimer.theme') === 'dark');

  // timer
  const [isRunning, setIsRunning] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [manualEntry, setManualEntry] = useState('');
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdTimeoutRef = useRef<number | null>(null);

  // runtime
  const [sessionStatus, setSessionStatus] = useState<'idle' | 'active' | 'complete'>('idle');
  const [currentAttemptIndex, setCurrentAttemptIndex] = useState(0); // individual mode
  const [scrambles, setScrambles] = useState<Scramble[]>([]); // individual: per attempt; combined: one per puzzle
  const [challengeSplits, setChallengeSplits] = useState<ChallengeSplit[]>([]);
  const [challengePuzzleIndex, setChallengePuzzleIndex] = useState(0); // which puzzle in combined challenge is next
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
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('meowtimer.theme', dark ? 'dark' : 'light');
  }, [dark]);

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
        const nextId = (stored && loaded.some((s) => s.id === stored)) ? stored : loaded[0].id;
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

  const startTimer = useCallback(() => {
    if (!activeSession || sessionStatus !== 'active' || isRunning) return;
    if (isCombined) {
      if (scrambles.length !== combinedPuzzles.length || combinedPuzzles.length === 0) return;
    } else {
      if (!currentIndividualScramble) return;
    }
    startRef.current = performance.now();
    setElapsedMs(0);
    setIsRunning(true);
    rafRef.current = requestAnimationFrame(tick);
  }, [activeSession, sessionStatus, isRunning, isCombined, scrambles.length, combinedPuzzles.length, currentIndividualScramble, tick]);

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
    const prevCumulative = challengeSplits.length > 0 ? challengeSplits[challengeSplits.length - 1].cumulativeMs : 0;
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
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (isRunning) {
          if (isCombined) void recordChallengeSplitOrStop();
          else void stopIndividualTimer();
          return;
        }
        if (sessionStatus === 'active') {
          const canStart = isCombined ? (scrambles.length === combinedPuzzles.length && combinedPuzzles.length > 0) : !!currentIndividualScramble;
          if (canStart) {
            setIsHolding(true);
            setIsReady(false);
            if (holdTimeoutRef.current) window.clearTimeout(holdTimeoutRef.current);
            holdTimeoutRef.current = window.setTimeout(() => setIsReady(true), 200);
          }
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (isRunning) return;
        const wasReady = isReady;
        setIsHolding(false);
        setIsReady(false);
        if (holdTimeoutRef.current) { window.clearTimeout(holdTimeoutRef.current); holdTimeoutRef.current = null; }
        if (wasReady) startTimer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, [isRunning, isReady, sessionStatus, isCombined, scrambles.length, combinedPuzzles.length, currentIndividualScramble, startTimer, recordChallengeSplitOrStop, stopIndividualTimer]);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (holdTimeoutRef.current) window.clearTimeout(holdTimeoutRef.current);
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

  const handleDeleteSession = async (id) => {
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
    const copy = { ...activeSession, id: copyId, name: configCopy.name, config: configCopy, scrambles: [], solved: [], checkpoints: [], currentAttemptIndex: 0, status: 'idle', startTime: null };
    await saveSession(copy);
    setSessions((prev) => [...prev, copy]);
    setActiveSessionId(copy.id);
  };

  const handleGenerateScrambles = async () => {
    if (!activeSession || !config) return;
    setGenError(null);
    setIsGenerating(true);
    try {
      const puzzles = isCombined ? config.puzzles : buildInterleavedPlan(config);
      if (puzzles.length === 0) { setGenError('Add at least one puzzle.'); return; }
      const out = [];
      for (const p of puzzles) out.push(await generateScramble(p));
      const updated = { ...activeSession, scrambles: out, currentAttemptIndex: 0, status: 'idle' };
      await persistSession(updated);
      setScrambles(out);
      setCurrentAttemptIndex(0);
      setSessionStatus('idle');
      setChallengeSplits([]);
      setChallengePuzzleIndex(0);
      setLastChallenge(null);
    } catch (e) {
      console.error(e);
      setGenError(e?.message || 'Failed to generate scrambles.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartSession = async () => {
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
        const out = [];
        for (const p of puzzles) out.push(await generateScramble(p));
        nextScrambles = out;
        setScrambles(out);
      } catch (e) {
        setGenError(e?.message || 'Failed to generate scrambles.');
        setIsGenerating(false);
        return;
      }
      setIsGenerating(false);
    }
    const updated = { ...activeSession, scrambles: nextScrambles, currentAttemptIndex: 0, status: 'active' };
    await persistSession(updated);
    setCurrentAttemptIndex(0);
    setSessionStatus('active');
    setElapsedMs(0);
    setChallengeSplits([]);
    setChallengePuzzleIndex(0);
    setLastChallenge(null);
  };

  const handleResetSession = async () => {
    if (!activeSession) return;
    stopRaf();
    startRef.current = null;
    setIsRunning(false);
    setIsHolding(false);
    setIsReady(false);
    setElapsedMs(0);
    const updated = { ...activeSession, currentAttemptIndex: 0, status: 'idle' };
    await persistSession(updated);
    setCurrentAttemptIndex(0);
    setSessionStatus('idle');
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

  const handlePenalty = async (solveId, penalty) => {
    const target = solves.find((s) => s.id === solveId);
    if (!target) return;
    const updated = { ...target, penalty };
    await saveSolve(updated);
    setSolves((prev) => prev.map((s) => (s.id === solveId ? updated : s)));
  };

  const handleDeleteLastSolve = async () => {
    if (!activeSession || solves.length === 0) return;
    const last = solves[solves.length - 1];
    await dbDeleteSolve(last.id);
    setSolves((prev) => prev.slice(0, -1));
    const newIndex = Math.max(0, currentAttemptIndex - (sessionStatus === 'complete' ? 0 : 1));
    const updated = { ...activeSession, currentAttemptIndex: newIndex, status: 'active' };
    await persistSession(updated);
    setCurrentAttemptIndex(newIndex);
    setSessionStatus('active');
  };

  const handleDeleteChallenge = async (id) => {
    await deleteChallenge(id);
    setChallenges((prev) => prev.filter((c) => c.id !== id));
    if (lastChallenge?.id === id) setLastChallenge(null);
  };

  const displayTime = () => (elapsedMs > 0 || isRunning) ? formatTime(elapsedMs) : '0.00';
  const timerColor = isReady ? '#22c55e' : isHolding ? '#ef4444' : undefined;
  const bestCombined = challenges.length ? Math.min(...challenges.map(c => c.totalMs)) : null;
  const recentCombined = [...challenges].slice(-5).reverse();
  const leaderboard = [...challenges].sort((a,b)=>a.totalMs-b.totalMs).slice(0,10);
  const challengeStats = computeTotalsStats(challenges.map(c => c.totalMs));

  return (
    <div className="app-bg">
      <div className="app-shell min-h-screen text-foreground">
        <header className="sticky top-0 z-20 border-b border-white/30 dark:border-white/10" style={{ background: 'color-mix(in srgb, var(--bg) 72%, transparent)', backdropFilter: 'blur(18px) saturate(150%)' }}>
          <div className="max-w-[1500px] mx-auto px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold shadow-md" style={{ background: 'linear-gradient(135deg, #5fb0ff, #1e6ef4)' }}>M</div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight" style={{ letterSpacing: '-0.02em' }}>MeowTimer</h1>
                <div className="text-xs muted -mt-0.5">multi-puzzle speedcubing</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button className="btn btn-ghost btn-sm" onClick={() => setDark((v) => !v)}>{dark ? 'Light' : 'Dark'}</button>
              <button className="btn btn-primary btn-sm" onClick={() => setShowNewSessionModal(true)}>+ New Session</button>
            </div>
          </div>
        </header>

        <main className="max-w-[1500px] mx-auto p-4 space-y-4">
          {dbError ? (
            <div className="panel glass text-center space-y-3">
              <h2 className="text-lg font-semibold text-red-600">Database Error</h2>
              <p className="text-sm muted">{dbError}</p>
              <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
            </div>
          ) : dbLoading ? (
            <div className="panel glass text-center muted py-10">Loading sessions...</div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)_340px] gap-4 items-start">
              <aside className="panel glass space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="panel-title">Sessions</h2>
                  <span className="text-xs muted">{sessions.length}</span>
                </div>
                <div className="space-y-2 max-h-[46vh] overflow-auto pr-1">
                  {sessions.map((s) => (
                    <button key={s.id} onClick={() => setActiveSessionId(s.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all ${s.id === activeSessionId ? 'border-blue-400/60 bg-blue-500/10 shadow-sm' : 'border-transparent bg-white/30 dark:bg-white/5 hover:bg-white/60 dark:hover:bg-white/10'}`}>
                      <div className="font-medium text-sm truncate">{s.name}</div>
                      <div className="text-xs muted truncate mt-0.5">
                        <span className="mr-1">{s.config.mode === 'continuous' ? 'Combined' : 'Individual'}</span>· {(s.config.puzzles || []).map(getPuzzleName).join(', ')}
                      </div>
                    </button>
                  ))}
                </div>
                {activeSession && (
                  <div className="border-t border-black/10 dark:border-white/10 pt-3 space-y-2">
                    <div className="text-xs muted">Active session</div>
                    {editingName ? (
                      <div className="flex gap-2">
                        <input className="input" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void handleRenameSession(); if (e.key === 'Escape') { setEditingName(false); setNameDraft(activeSession.name); } }} />
                        <button className="btn btn-primary btn-sm" onClick={() => void handleRenameSession()}>Save</button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium truncate">{activeSession.name}</div>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setEditingName(true); setNameDraft(activeSession.name); }}>Rename</button>
                      </div>
                    )}
                    <div className="flex gap-2 flex-wrap">
                      <button className="btn btn-sm" onClick={() => void handleDuplicateSession()}>Duplicate</button>
                      <button className="btn btn-sm btn-danger" onClick={() => void handleDeleteSession(activeSession.id)}>Delete</button>
                    </div>
                  </div>
                )}
              </aside>

              <section className="panel glass space-y-4 min-w-0">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <div className="text-sm muted">{isCombined ? 'Combined challenge' : 'Individual solve'}</div>
                    <div className="font-semibold text-lg" style={{ letterSpacing: '-0.01em' }}>
                      {isCombined ? (combinedPuzzles.length ? combinedPuzzles.map(getPuzzleName).join(' + ') : 'No puzzles selected') : getPuzzleName(currentIndividualPuzzle as PuzzleType)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="text-sm muted flex items-center gap-2">
                      Mode
                      <select className="select" style={{ width: 'auto' }} value={config?.mode || 'individual'} onChange={(e) => { const m = e.target.value as TimerMode; if (activeSession) void updateActiveConfig({ ...activeSession.config, mode: m }); }}>
                        <option value="individual">Individual</option>
                        <option value="continuous">Combined Challenge</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="timer-card rounded-2xl border border-white/40 dark:border-white/10 p-6 md:p-8 text-center space-y-3">
                  <div className="text-xs uppercase tracking-[0.14em] muted">
                    {isCombined
                      ? (sessionStatus === 'active' ? (isRunning ? `Solving ${challengePuzzleIndex + 1} of ${combinedPuzzles.length}: ${getPuzzleName(nextChallengePuzzle || combinedPuzzles[0])}` : `Ready — ${combinedPuzzles.length} puzzles`) : sessionStatus === 'complete' ? 'Challenge complete' : 'Ready')
                      : (sessionStatus === 'active' ? `Attempt ${Math.min(currentAttemptIndex + 1, Math.max(individualPlan.length, 1))} of ${individualPlan.length || 0}` : sessionStatus === 'complete' ? 'Session complete' : 'Ready')}
                  </div>
                  <div className="timer-display" style={{ fontSize: 'clamp(3.2rem, 10vw, 6.5rem)', color: timerColor }}>
                    {displayTime()}
                  </div>
                  <div className="text-sm muted min-h-[1.25rem]">
                    {isRunning
                      ? (isCombined ? `Space: record split (${Math.min(challengePuzzleIndex + 1, combinedPuzzles.length)}/${combinedPuzzles.length})${challengePuzzleIndex + 1 === combinedPuzzles.length ? ' — final stops timer' : ''}` : 'Running — press Space to stop')
                      : isReady ? 'Release Space to start'
                      : isHolding ? 'Hold...'
                      : sessionStatus === 'active' ? 'Hold Space to ready, release to start' : 'Generate scrambles and start'}
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                    <button className="btn btn-primary" onClick={() => { if (isRunning) { if (isCombined) void recordChallengeSplitOrStop(); else void stopIndividualTimer(); } else startTimer(); }} disabled={sessionStatus !== 'active' || (isCombined ? scrambles.length !== combinedPuzzles.length || combinedPuzzles.length === 0 : !currentIndividualScramble)}>
                      {isRunning ? (isCombined ? (challengePuzzleIndex + 1 === combinedPuzzles.length ? 'Stop (Final)' : 'Split') : 'Stop') : 'Start'}
                    </button>
                    <button className="btn" onClick={() => { stopRaf(); startRef.current = null; setIsRunning(false); setElapsedMs(0); setChallengeSplits([]); setChallengePuzzleIndex(0); }}>Reset Timer</button>
                    <button className="btn" onClick={() => void handleResetSession()}>Reset Session</button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="panel-title">{isCombined ? 'Challenge Scrambles' : 'Scramble'}</h3>
                      <p className="text-xs muted mt-0.5">{isCombined ? 'All scrambles shown at once. Scramble every cube before starting.' : 'Current attempt scramble.'}</p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <button className="btn btn-sm" onClick={() => void handleGenerateScrambles()} disabled={isGenerating || !activeSession}>{isGenerating ? 'Generating...' : 'Generate Scrambles'}</button>
                      <button className="btn btn-sm btn-primary" onClick={() => void handleStartSession()} disabled={isGenerating || !activeSession || (isCombined ? combinedPuzzles.length === 0 : individualPlan.length === 0)}>Start Session</button>
                    </div>
                  </div>
                  {genError && <div className="text-sm text-red-600">{genError}</div>}

                  {isCombined ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {combinedPuzzles.map((p, i) => {
                        const sc = scrambles[i];
                        const split = challengeSplits[i];
                        const isActive = sessionStatus === 'active' && isRunning && challengePuzzleIndex === i;
                        const isDone = !!split;
                        return (
                          <div key={`${p}-${i}`} className={`scramble-card ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs muted font-mono">{i + 1}</span>
                                <span className="font-medium">{getPuzzleName(p)}</span>
                              </div>
                              <span className={`pill ${isDone ? 'pill-done' : isActive ? '' : 'pill-pending'}`}>{isDone ? `Done ${formatTime(split.splitMs)}` : isActive ? 'Current' : 'Pending'}</span>
                            </div>
                            <div className="font-mono text-sm leading-relaxed break-words" style={{ color: 'var(--fg)' }}>
                              {sc ? sc.notation : <span className="muted">No scramble generated yet.</span>}
                            </div>
                            {split && (
                              <div className="mt-2 text-xs muted flex gap-3 flex-wrap">
                                <span>Split: <span className="font-mono text-foreground">{formatTime(split.splitMs)}</span></span>
                                <span>Cumulative: <span className="font-mono text-foreground">{formatTime(split.cumulativeMs)}</span></span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {combinedPuzzles.length === 0 && <div className="text-sm muted">Add puzzles in the setup below.</div>}
                    </div>
                  ) : (
                    <div className="scramble-card">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-medium">{getPuzzleName(currentIndividualPuzzle as PuzzleType)}</span>
                        <span className="text-xs muted">{currentIndividualScramble ? 'Ready' : 'Not generated'}</span>
                      </div>
                      <div className="font-mono text-sm leading-relaxed break-words">
                        {currentIndividualScramble ? currentIndividualScramble.notation : <span className="muted">No scramble yet. Generate scrambles or start the session.</span>}
                      </div>
                    </div>
                  )}
                </div>

                {!isCombined && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <h3 className="font-semibold">Manual Entry</h3>
                      <div className="flex gap-2">
                        <input className="input" placeholder="Seconds (e.g. 12.34)" value={manualEntry} onChange={(e) => setManualEntry(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void handleManualAdd(); }} disabled={sessionStatus !== 'active' || !currentIndividualScramble} />
                        <button className="btn" onClick={() => void handleManualAdd()} disabled={sessionStatus !== 'active' || !currentIndividualScramble}>Add</button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <h3 className="font-semibold">Actions</h3>
                      <div className="flex gap-2 flex-wrap">
                        <button className="btn btn-sm" onClick={() => void handleDeleteLastSolve()} disabled={solves.length === 0}>Delete Last Solve</button>
                        {sessionStatus === 'complete' && <span className="text-sm text-green-600 self-center">Session complete.</span>}
                      </div>
                      <p className="text-xs muted">Space: hold to ready, release to start. Press Space while running to stop and record.</p>
                    </div>
                  </div>
                )}

                {isCombined && (
                  <div className="rounded-xl border border-black/5 dark:border-white/10 p-3 bg-white/30 dark:bg-white/5 text-sm muted">
                    <span className="font-medium text-foreground">How it works:</span> Generate shows one scramble per puzzle. Start one master timer. Press Space after each puzzle to record a split; the final Space stops the challenge. Total = sum of splits.
                  </div>
                )}
              </section>

              <aside className="panel glass space-y-4">
                {isCombined ? (
                  <>
                    <div>
                      <h2 className="panel-title">Combined Results</h2>
                      <p className="text-xs muted mt-1">Best combined: <span className="font-mono text-foreground">{bestCombined !== null ? formatTime(bestCombined) : '-'}</span></p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-medium text-sm">Challenge Metrics</h3>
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
                          <div key={m.label} className="rounded-lg border border-border surface-soft p-2.5">
                            <div className="text-xs muted">{m.label}</div>
                            <div className="font-mono text-sm font-semibold mt-0.5">{formatTime(m.value)}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {lastChallenge && (
                      <div className="rounded-xl p-3 border border-green-500/20 space-y-2" style={{ background: 'color-mix(in srgb, #22c55e 10%, transparent)' }}>
                        <div className="text-sm font-medium text-green-700 dark:text-green-400">Last challenge</div>
                        <div className="text-2xl font-mono" style={{ color: 'var(--fg)' }}>{formatTime(lastChallenge.totalMs)}</div>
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

                    <div className="divider"></div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-medium text-sm">Leaderboard</h3>
                        <span className="text-xs muted">Top {Math.min(leaderboard.length, 10)}</span>
                      </div>
                      {leaderboard.length === 0 ? <div className="text-sm muted">No completed challenges yet.</div> : (
                        <div className="space-y-1.5">
                          {leaderboard.map((c, i) => (
                            <div key={c.id} className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 border ${i === 0 ? 'border-yellow-400/40 bg-yellow-400/10' : 'border-black/5 dark:border-white/10 bg-white/20 dark:bg-white/5'}`}>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-5 text-xs font-mono ${i === 0 ? 'text-yellow-600 dark:text-yellow-400' : 'muted'}`}>#{i + 1}</span>
                                <div className="min-w-0">
                                  <div className="font-mono text-sm font-medium">{formatTime(c.totalMs)}</div>
                                  <div className="text-[11px] muted truncate">{c.puzzles.map(getPuzzleName).join(' + ')}</div>
                                </div>
                              </div>
                              <div className="text-[11px] muted whitespace-nowrap">{new Date(c.timestamp).toLocaleDateString()}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="divider"></div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-medium text-sm">Recent</h3>
                        <span className="text-xs muted">{challenges.length}</span>
                      </div>
                      {recentCombined.length === 0 ? <div className="text-sm muted">No completed challenges yet.</div> : (
                        <div className="space-y-2 max-h-[28vh] overflow-auto pr-1">
                          {recentCombined.map((c) => (
                            <div key={c.id} className="rounded-xl border border-black/8 dark:border-white/10 p-3 bg-white/30 dark:bg-white/5">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="font-mono font-medium">{formatTime(c.totalMs)}</div>
                                  <div className="text-xs muted">{new Date(c.timestamp).toLocaleString()}</div>
                                </div>
                                <button className="btn btn-ghost btn-sm" onClick={() => void handleDeleteChallenge(c.id)}>Delete</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="panel-title">Statistics</h2>
                    <StatisticsPanel solves={solves} />
                    <div className="divider"></div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-medium text-sm">Best Solves</h3>
                        <span className="text-xs muted">Top 10</span>
                      </div>
                      {solves.filter(s => s.penalty !== 'dnf').length === 0 ? <div className="text-sm muted">No solves yet.</div> : (
                        <div className="space-y-1.5">
                          {[...solves].filter(s => s.penalty !== 'dnf').map(s => ({...s, effective: (s.rawTime ?? s.time) + (s.penalty === '+2' ? 2000 : 0)})).sort((a,b)=>a.effective-b.effective).slice(0,10).map((s, i) => (
                            <div key={s.id} className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 border ${i === 0 ? 'border-yellow-400/40 bg-yellow-400/10' : 'border-black/5 dark:border-white/10 bg-white/20 dark:bg-white/5'}`}>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-5 text-xs font-mono ${i === 0 ? 'text-yellow-600 dark:text-yellow-400' : 'muted'}`}>#{i + 1}</span>
                                <div className="min-w-0">
                                  <div className="font-mono text-sm font-medium">{formatTime(s.effective)}</div>
                                  <div className="text-[11px] muted truncate">{getPuzzleName(s.puzzle)}{s.penalty === '+2' ? ' (+2)' : ''}</div>
                                </div>
                              </div>
                              <div className="text-[11px] muted whitespace-nowrap">{new Date(s.timestamp).toLocaleDateString()}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </aside>
            </div>
          )}

          {!dbLoading && !dbError && activeSession && (
            <div className="panel glass">
              <SessionBuilder config={activeSession.config} onChange={(next) => void updateActiveConfig(next)} disabled={sessionStatus === 'active' || isRunning} />
            </div>
          )}

          {!dbLoading && !dbError && activeSession && (
            <div className="panel glass space-y-3">
              {isCombined ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="panel-title">Challenge History (Details)</h2>
                    <span className="text-xs muted">{challenges.length} completed</span>
                  </div>
                  {challenges.length === 0 ? <div className="text-sm muted">No combined challenges completed yet.</div> : (
                    <div className="overflow-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left border-b border-black/10 dark:border-white/10">
                            <th className="py-2 pr-2">#</th>
                            <th className="py-2 pr-2">Date</th>
                            <th className="py-2 pr-2">Puzzles</th>
                            <th className="py-2 pr-2">Splits</th>
                            <th className="py-2 pr-2">Total</th>
                            <th className="py-2 pr-2">Sum check</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...challenges].reverse().map((c, i) => {
                            const sum = c.splits.reduce((a, s) => a + s.splitMs, 0);
                            return (
                              <tr key={c.id} className="border-b border-black/5 dark:border-white/5 align-top">
                                <td className="py-2 pr-2 muted">{challenges.length - i}</td>
                                <td className="py-2 pr-2 muted whitespace-nowrap">{new Date(c.timestamp).toLocaleString()}</td>
                                <td className="py-2 pr-2">{c.puzzles.map(getPuzzleName).join(' → ')}</td>
                                <td className="py-2 pr-2 font-mono text-xs">
                                  {c.splits.map((sp, j) => <span key={j} className="inline-block mr-2">{getPuzzleName(sp.puzzle)}: {formatTime(sp.splitMs)}</span>)}
                                </td>
                                <td className="py-2 pr-2 font-mono font-medium">{formatTime(c.totalMs)}</td>
                                <td className="py-2 pr-2 font-mono text-xs muted">{formatTime(sum)}{sum === c.totalMs ? ' ✓' : ''}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="panel-title">Solves</h2>
                    <span className="text-xs muted">{solves.length} total</span>
                  </div>
                  {solves.length === 0 ? (
                    <div className="text-sm muted">No solves yet.</div>
                  ) : (
                    <div className="overflow-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left border-b border-black/10 dark:border-white/10">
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
                              <tr key={s.id} className="border-b border-black/5 dark:border-white/5 align-top">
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
                                <td className="py-2 pr-2 font-mono text-xs muted max-w-[420px] truncate" title={s.scrambleNotation}>{s.scrambleNotation}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </main>

        {showNewSessionModal && (
          <div className="fixed inset-0 bg-black/30 flex items-center justify-center p-4 z-50" style={{ backdropFilter: 'blur(6px)' }} onClick={(e) => { if (e.target === e.currentTarget) setShowNewSessionModal(false); }}>
            <div className="panel glass w-full max-w-md space-y-4">
              <h2 className="text-lg font-semibold">New Session</h2>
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
    </div>
  );
}
