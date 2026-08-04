export type OfflineSyncStatus =
  | 'local_only'
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'failed'
  | 'conflict';

export interface OfflineDraftData {
  title: string;
  content: string;
  coverImage: string;
  visibility: string;
  publishScope: string;
  groupIds: number[];
  tags: string[];
}

export interface OfflineDraftRecord {
  key: string;
  accountId: string;
  articleId: number | null;
  sourceVersionId: number;
  baseUpdatedAt: string | null;
  data: OfflineDraftData;
  savedAt: number;
  status: OfflineSyncStatus;
  error?: string;
}

const DB_NAME = 'starwrite-offline-writing';
const DB_VERSION = 1;
const DRAFT_STORE = 'drafts';
const TASK_STORE = 'syncTasks';

export function offlineDraftKey(accountId: string | number, articleId: string | number, sourceVersionId = 0) {
  return `${String(accountId)}:${String(articleId)}:${sourceVersionId}`;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        const drafts = db.createObjectStore(DRAFT_STORE, { keyPath: 'key' });
        drafts.createIndex('accountId', 'accountId', { unique: false });
      }
      if (!db.objectStoreNames.contains(TASK_STORE)) {
        const tasks = db.createObjectStore(TASK_STORE, { keyPath: 'key' });
        tasks.createIndex('accountId', 'accountId', { unique: false });
        tasks.createIndex('status', 'status', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

export async function saveOfflineDraft(record: OfflineDraftRecord, queueSync = false) {
  const db = await openDatabase();
  try {
    const transaction = db.transaction([DRAFT_STORE, TASK_STORE], 'readwrite');
    transaction.objectStore(DRAFT_STORE).put(record);
    if (queueSync) transaction.objectStore(TASK_STORE).put(record);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed'));
      transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
}

export async function readOfflineDraft(key: string): Promise<OfflineDraftRecord | null> {
  const db = await openDatabase();
  try {
    return (await requestResult(db.transaction(DRAFT_STORE).objectStore(DRAFT_STORE).get(key))) || null;
  } finally {
    db.close();
  }
}

export async function listPendingSyncTasks(accountId: string): Promise<OfflineDraftRecord[]> {
  const db = await openDatabase();
  try {
    const all = await requestResult(db.transaction(TASK_STORE).objectStore(TASK_STORE).index('accountId').getAll(accountId));
    return all.filter(task => task.status === 'pending' || task.status === 'failed' || task.status === 'conflict');
  } finally {
    db.close();
  }
}

export async function updateOfflineSyncStatus(key: string, status: OfflineSyncStatus, error?: string) {
  const db = await openDatabase();
  try {
    const transaction = db.transaction([DRAFT_STORE, TASK_STORE], 'readwrite');
    for (const storeName of [DRAFT_STORE, TASK_STORE]) {
      const store = transaction.objectStore(storeName);
      const record = await requestResult(store.get(key)) as OfflineDraftRecord | undefined;
      if (record) store.put({ ...record, status, error });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('IndexedDB update failed'));
    });
  } finally {
    db.close();
  }
}

export async function removeOfflineDraft(key: string) {
  const db = await openDatabase();
  try {
    const transaction = db.transaction([DRAFT_STORE, TASK_STORE], 'readwrite');
    transaction.objectStore(DRAFT_STORE).delete(key);
    transaction.objectStore(TASK_STORE).delete(key);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('IndexedDB delete failed'));
    });
  } finally {
    db.close();
  }
}

export async function markAccountSignedOut(accountId: string) {
  const drafts = await listAccountDrafts(accountId);
  await Promise.all(drafts.map(record =>
    updateOfflineSyncStatus(record.key, 'local_only', '账号已退出，重新登录后可继续同步')));
}

async function listAccountDrafts(accountId: string): Promise<OfflineDraftRecord[]> {
  const db = await openDatabase();
  try {
    return await requestResult(
      db.transaction(DRAFT_STORE).objectStore(DRAFT_STORE).index('accountId').getAll(accountId));
  } finally {
    db.close();
  }
}

export function hasOfflineConflict(
  baseUpdatedAt: string | null,
  cloudUpdatedAt: string | null | undefined,
  local: Pick<OfflineDraftData, 'title' | 'content'>,
  cloud: { title?: string; content?: string },
) {
  if (!baseUpdatedAt || !cloudUpdatedAt || baseUpdatedAt === cloudUpdatedAt) return false;
  return local.title !== (cloud.title || '') || local.content !== (cloud.content || '');
}
