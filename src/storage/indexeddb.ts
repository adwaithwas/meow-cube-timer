import type {
  SessionData,
  Scramble,
  SolveRecord,
  Checkpoint,
} from '../types';
import type { ChallengeRecord } from '../types/challenge';

const DB_NAME = 'meowtimer-db';
const DB_VERSION = 2;
const SESSIONS_STORE = 'sessions';
const SOLVES_STORE = 'solves';
const SCRAMBLES_STORE = 'scrambles';
const CHECKPOINTS_STORE = 'checkpoints';
const PREFS_STORE = 'prefs';
const CHALLENGES_STORE = 'challenges';

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export async function initDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        const sessionsStore = db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
        sessionsStore.createIndex('name', 'name', { unique: false });
      }
      if (!db.objectStoreNames.contains(SOLVES_STORE)) {
        const solvesStore = db.createObjectStore(SOLVES_STORE, { keyPath: 'id' });
        solvesStore.createIndex('sessionId', 'sessionId', { unique: false });
        solvesStore.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(SCRAMBLES_STORE)) {
        db.createObjectStore(SCRAMBLES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHECKPOINTS_STORE)) {
        db.createObjectStore(CHECKPOINTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PREFS_STORE)) {
        db.createObjectStore(PREFS_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(CHALLENGES_STORE)) {
        const store = db.createObjectStore(CHALLENGES_STORE, { keyPath: 'id' });
        store.createIndex('sessionId', 'sessionId', { unique: false });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveSession(session: SessionData): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(SESSIONS_STORE, 'readwrite');
  tx.objectStore(SESSIONS_STORE).put(session);
  await txDone(tx);
}

export async function getSession(id: string): Promise<SessionData | null> {
  const db = await initDB();
  const tx = db.transaction(SESSIONS_STORE, 'readonly');
  const result = await reqToPromise(tx.objectStore(SESSIONS_STORE).get(id));
  return (result as SessionData) || null;
}

export async function getAllSessions(): Promise<SessionData[]> {
  const db = await initDB();
  const tx = db.transaction(SESSIONS_STORE, 'readonly');
  const result = await reqToPromise(tx.objectStore(SESSIONS_STORE).getAll());
  return (result as SessionData[]) || [];
}

export async function deleteSession(id: string): Promise<void> {
  const db = await initDB();
  const storeNames = [SESSIONS_STORE, SOLVES_STORE, CHALLENGES_STORE].filter(n => db.objectStoreNames.contains(n));
  const tx = db.transaction(storeNames, 'readwrite');
  tx.objectStore(SESSIONS_STORE).delete(id);

  const deleteBySession = async (storeName: string) => {
    if (!storeNames.includes(storeName)) return;
    const store = tx.objectStore(storeName);
    if (store.indexNames.contains('sessionId')) {
      const index = store.index('sessionId');
      const req = index.openCursor(IDBKeyRange.only(id));
      await new Promise<void>((resolve, reject) => {
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) { cursor.delete(); cursor.continue(); } else resolve();
        };
        req.onerror = () => reject(req.error);
      });
    } else {
      const all = await reqToPromise(store.getAll());
      for (const s of all as any[]) {
        if (s.sessionId === id) store.delete(s.id);
      }
    }
  };

  await deleteBySession(SOLVES_STORE);
  await deleteBySession(CHALLENGES_STORE);
  await txDone(tx);
}

export async function saveSolve(solve: SolveRecord): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(SOLVES_STORE, 'readwrite');
  tx.objectStore(SOLVES_STORE).put(solve);
  await txDone(tx);
}

export async function deleteSolve(id: string): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(SOLVES_STORE, 'readwrite');
  tx.objectStore(SOLVES_STORE).delete(id);
  await txDone(tx);
}

export async function getSolvesBySession(sessionId: string): Promise<SolveRecord[]> {
  const db = await initDB();
  const tx = db.transaction(SOLVES_STORE, 'readonly');
  const store = tx.objectStore(SOLVES_STORE);
  let solves: SolveRecord[] = [];
  if (store.indexNames.contains('sessionId')) {
    solves = (await reqToPromise(store.index('sessionId').getAll(sessionId))) as SolveRecord[];
  } else {
    const all = (await reqToPromise(store.getAll())) as SolveRecord[];
    solves = all.filter((s) => s.sessionId === sessionId);
  }
  solves.sort((a, b) => a.timestamp - b.timestamp);
  return solves;
}

export async function saveChallenge(record: ChallengeRecord): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(CHALLENGES_STORE, 'readwrite');
  tx.objectStore(CHALLENGES_STORE).put(record);
  await txDone(tx);
}

export async function getChallengesBySession(sessionId: string): Promise<ChallengeRecord[]> {
  const db = await initDB();
  if (!db.objectStoreNames.contains(CHALLENGES_STORE)) return [];
  const tx = db.transaction(CHALLENGES_STORE, 'readonly');
  const store = tx.objectStore(CHALLENGES_STORE);
  let items: ChallengeRecord[] = [];
  if (store.indexNames.contains('sessionId')) {
    items = (await reqToPromise(store.index('sessionId').getAll(sessionId))) as ChallengeRecord[];
  } else {
    const all = (await reqToPromise(store.getAll())) as ChallengeRecord[];
    items = all.filter((s) => s.sessionId === sessionId);
  }
  items.sort((a, b) => a.timestamp - b.timestamp);
  return items;
}

export async function deleteChallenge(id: string): Promise<void> {
  const db = await initDB();
  if (!db.objectStoreNames.contains(CHALLENGES_STORE)) return;
  const tx = db.transaction(CHALLENGES_STORE, 'readwrite');
  tx.objectStore(CHALLENGES_STORE).delete(id);
  await txDone(tx);
}

export async function saveScramble(scramble: Scramble): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(SCRAMBLES_STORE, 'readwrite');
  tx.objectStore(SCRAMBLES_STORE).put(scramble);
  await txDone(tx);
}

export async function getAllScrambles(): Promise<Scramble[]> {
  const db = await initDB();
  const tx = db.transaction(SCRAMBLES_STORE, 'readonly');
  return ((await reqToPromise(tx.objectStore(SCRAMBLES_STORE).getAll())) as Scramble[]) || [];
}

export async function saveCheckpoint(checkpoint: Checkpoint): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(CHECKPOINTS_STORE, 'readwrite');
  tx.objectStore(CHECKPOINTS_STORE).put(checkpoint);
  await txDone(tx);
}

export async function getCheckpointsBySession(sessionId: string): Promise<Checkpoint[]> {
  const db = await initDB();
  const tx = db.transaction(CHECKPOINTS_STORE, 'readonly');
  const all = ((await reqToPromise(tx.objectStore(CHECKPOINTS_STORE).getAll())) as Checkpoint[]) || [];
  return all.filter((c: any) => c.sessionId === sessionId);
}

export function exportDataAsJSON(sessions: SessionData[]): string {
  return JSON.stringify({ sessions }, null, 2);
}

export function importDataFromJSON(jsonString: string): { sessions: SessionData[]; error?: string } {
  try {
    const data = JSON.parse(jsonString);
    if (!data.sessions || !Array.isArray(data.sessions)) {
      return { sessions: [], error: 'Invalid data format: expected sessions array' };
    }
    for (const session of data.sessions) {
      if (!session.id || !session.name || !session.config) {
        return { sessions: [], error: 'Invalid session format: missing required fields' };
      }
    }
    return { sessions: data.sessions as SessionData[] };
  } catch {
    return { sessions: [], error: 'Invalid JSON format' };
  }
}
