import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { supabase } from '../services/supabase';
import { isApplyingRemoteHydration, useTracklyStore } from '../stores/useTracklyStore';

type CloudStatus = 'idle' | 'loading' | 'ready' | 'error';
type CloudSyncValue = {
  status: CloudStatus;
  error: string;
  online: boolean;
  retry: () => void;
};
type WorkspaceState = ReturnType<typeof useTracklyStore.getState>;
type WorkspaceSnapshot = Partial<WorkspaceState> & { clientUpdatedAt?: string };

const CloudContext = createContext<CloudSyncValue | null>(null);
const CLOUD_REQUEST_TIMEOUT_MS = 15_000;
const LOCAL_UPDATED_AT_KEY = 'trackly-workspace-local-updated-at';
const OWNER_SNAPSHOT_KEY = 'trackly-workspace-owner';

const ownerKey = (ownerId: string, prefix: string) => `${prefix}:${encodeURIComponent(ownerId)}`;
const timestampNumber = (value: unknown) => {
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const readStorage = (key: string) => {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeStorage = (key: string, value: string) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // The in-memory workspace still works when storage is unavailable.
  }
};
const removeStorage = (key: string) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage-restricted WebViews.
  }
};
const localTimestampValue = (ownerId: string) =>
  readStorage(ownerKey(ownerId, LOCAL_UPDATED_AT_KEY));
const localTimestamp = (ownerId: string) => timestampNumber(localTimestampValue(ownerId));
const shouldHydrate = (payload: unknown, row: unknown, ownerId: string) => {
  const local = localTimestamp(ownerId);
  if (local === null) return true;
  const candidate =
    payload && typeof payload === 'object'
      ? (payload as { clientUpdatedAt?: unknown }).clientUpdatedAt
      : undefined;
  const rowTime =
    row && typeof row === 'object' ? (row as { updated_at?: unknown }).updated_at : undefined;
  const remote = timestampNumber(candidate) ?? timestampNumber(rowTime);
  // Never replace a newer device copy with an older or unversioned response.
  return remote !== null && remote > local;
};
const snapshotFromState = (state: WorkspaceState): WorkspaceSnapshot => ({
  ownerId: state.ownerId,
  tasks: state.tasks,
  habits: state.habits,
  schedule: state.schedule,
  notes: state.notes,
  journalEntries: state.journalEntries,
  preferences: state.preferences,
  clientUpdatedAt: localTimestampValue(state.ownerId) || undefined,
});
const writeSnapshot = (ownerId: string, snapshot: WorkspaceSnapshot) => {
  writeStorage(ownerKey(ownerId, OWNER_SNAPSHOT_KEY), JSON.stringify(snapshot));
};
const readSnapshot = (ownerId: string): WorkspaceSnapshot | null => {
  const raw = readStorage(ownerKey(ownerId, OWNER_SNAPSHOT_KEY));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as WorkspaceSnapshot)
      : null;
  } catch {
    return null;
  }
};

async function withDeadline<T>(operation: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Cloud request timed out')),
      CLOUD_REQUEST_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([operation, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function useCloudSync() {
  const value = useContext(CloudContext);
  if (!value) throw new Error('useCloudSync must be used inside CloudSync');
  return value;
}

/** Restores and synchronizes the private workspace without hiding recoverable errors. */
export function CloudSync({ children }: { children: ReactNode }) {
  const { user, loading, configured } = useAuth();
  const ownerId = useTracklyStore((s) => s.ownerId);
  const tasks = useTracklyStore((s) => s.tasks),
    habits = useTracklyStore((s) => s.habits),
    schedule = useTracklyStore((s) => s.schedule),
    notes = useTracklyStore((s) => s.notes),
    journalEntries = useTracklyStore((s) => s.journalEntries),
    preferences = useTracklyStore((s) => s.preferences),
    hydrate = useTracklyStore((s) => s.hydrate),
    setOwnerId = useTracklyStore((s) => s.setOwnerId),
    clearWorkspace = useTracklyStore((s) => s.clearWorkspace);
  const [status, setStatus] = useState<CloudStatus>('idle');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
  );
  const remote = useRef(false);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  // Record local edits separately from remote hydration for last-write-wins restore.
  useEffect(() => {
    if (typeof localStorage === 'undefined') return;
    return useTracklyStore.subscribe((state, previous) => {
      if (isApplyingRemoteHydration()) return;
      const changed =
        state.tasks !== previous.tasks ||
        state.habits !== previous.habits ||
        state.schedule !== previous.schedule ||
        state.notes !== previous.notes ||
        state.journalEntries !== previous.journalEntries ||
        state.preferences !== previous.preferences;
      if (!changed) return;
      writeStorage(ownerKey(state.ownerId, LOCAL_UPDATED_AT_KEY), new Date().toISOString());
    });
  }, []);

  // Keep each account's device copy isolated when auth identity changes.
  useEffect(() => {
    if (loading) return;
    const nextOwner = user?.id || 'demo';
    const current = useTracklyStore.getState();
    if (current.ownerId === nextOwner) return;
    const signingOut = !user && current.ownerId !== 'demo';
    writeSnapshot(current.ownerId, snapshotFromState(current));
    const saved = readSnapshot(nextOwner);
    setOwnerId(nextOwner);
    if (saved) {
      const { ownerId: _ownerId, clientUpdatedAt, ...data } = saved;
      hydrate(data);
      // Returning to the signed-out demo must not silently replace the saved
      // appearance/consent choices with an older demo snapshot.
      if (signingOut) hydrate({ preferences: current.preferences });
      if (clientUpdatedAt) {
        writeStorage(ownerKey(nextOwner, LOCAL_UPDATED_AT_KEY), clientUpdatedAt);
      } else {
        removeStorage(ownerKey(nextOwner, LOCAL_UPDATED_AT_KEY));
      }
    } else {
      clearWorkspace(signingOut);
      removeStorage(ownerKey(nextOwner, LOCAL_UPDATED_AT_KEY));
    }
  }, [loading, user?.id, hydrate, setOwnerId, clearWorkspace]);

  useEffect(() => {
    const recover = () => {
      setOnline(true);
      retry();
    };
    const goOffline = () => setOnline(false);
    const goOnline = () => {
      setOnline(true);
      retry();
    };
    window.addEventListener('trackly:resume', recover);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('trackly:resume', recover);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [retry]);

  useEffect(() => {
    if (loading || !configured || !user || !supabase || ownerId !== user.id) {
      setStatus('idle');
      setError('');
      remote.current = false;
      return;
    }
    let live = true;
    const client = supabase;
    setStatus('loading');
    setError('');
    remote.current = false;

    const bootstrap = async () => {
      try {
        const { data, error: restoreError } = await withDeadline(
          client
            .from('trackly_workspaces')
            .select('payload,updated_at')
            .eq('user_id', user.id)
            .maybeSingle(),
        );
        if (!live) return;
        if (restoreError) {
          throw new Error(
            'Your cloud workspace could not be loaded. Your device copy is still available.',
          );
        }
        if (data?.payload) {
          if (shouldHydrate(data.payload, data, user.id)) {
            remote.current = true;
            hydrate(data.payload);
          }
        } else {
          const clientUpdatedAt = localTimestampValue(user.id) || new Date().toISOString();
          const payload = {
            tasks,
            habits,
            schedule,
            notes,
            journalEntries,
            preferences,
            clientUpdatedAt,
          };
          const { error: insertError } = await withDeadline(
            client
              .from('trackly_workspaces')
              .upsert(
                { user_id: user.id, payload, updated_at: clientUpdatedAt },
                { onConflict: 'user_id' },
              ),
          );
          if (insertError) {
            throw new Error(
              'Your cloud workspace could not be created. Your device copy is still available.',
            );
          }
          remote.current = true;
          hydrate(payload);
        }
        setStatus('ready');
        window.setTimeout(() => {
          remote.current = false;
        }, 0);
      } catch {
        if (!live) return;
        setStatus('error');
        setError('We couldn’t reach your cloud workspace. Your device copy is still available.');
      }
    };
    void bootstrap();

    const channel = client
      .channel(`trackly-workspace:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'trackly_workspaces',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (!live || !payload.new.payload) return;
          if (shouldHydrate(payload.new.payload, payload.new, user.id)) {
            remote.current = true;
            hydrate(payload.new.payload);
            setStatus('ready');
            window.setTimeout(() => {
              remote.current = false;
            }, 0);
          }
        },
      )
      .subscribe((channelStatus) => {
        if (live && channelStatus === 'CHANNEL_ERROR') {
          setError(
            'Live updates are unavailable. Your latest saved changes are still on this device.',
          );
        }
      });

    return () => {
      live = false;
      void client.removeChannel(channel);
    };
  }, [configured, loading, user?.id, ownerId, hydrate, attempt]);

  useEffect(() => {
    if (
      status !== 'ready' ||
      !user ||
      !supabase ||
      ownerId !== user.id ||
      remote.current ||
      !online
    )
      return;
    const client = supabase;
    const timer = window.setTimeout(async () => {
      try {
        const clientUpdatedAt = localTimestampValue(user.id) || new Date().toISOString();
        const { error: saveError } = await withDeadline(
          client.from('trackly_workspaces').upsert(
            {
              user_id: user.id,
              payload: {
                tasks,
                habits,
                schedule,
                notes,
                journalEntries,
                preferences,
                clientUpdatedAt,
              },
              updated_at: clientUpdatedAt,
            },
            { onConflict: 'user_id' },
          ),
        );
        if (saveError) {
          setError(
            'Your changes are saved on this device, but the cloud copy could not be updated.',
          );
        } else {
          setError('');
        }
      } catch {
        setError(
          'Cloud sync timed out. Your changes are still saved on this device; retry when online.',
        );
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    status,
    user?.id,
    ownerId,
    tasks,
    habits,
    schedule,
    notes,
    journalEntries,
    preferences,
    online,
  ]);

  return (
    <CloudContext.Provider value={{ status, error, online, retry }}>
      {children}
    </CloudContext.Provider>
  );
}
