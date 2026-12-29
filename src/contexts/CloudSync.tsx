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
import { useTracklyStore } from '../stores/useTracklyStore';

type CloudStatus = 'idle' | 'loading' | 'ready' | 'error';
type CloudSyncValue = {
  status: CloudStatus;
  error: string;
  online: boolean;
  retry: () => void;
};

const CloudContext = createContext<CloudSyncValue | null>(null);

export function useCloudSync() {
  const value = useContext(CloudContext);
  if (!value) throw new Error('useCloudSync must be used inside CloudSync');
  return value;
}

/** Restores and synchronizes the private workspace without hiding recoverable errors. */
export function CloudSync({ children }: { children: ReactNode }) {
  const { user, configured } = useAuth();
  const tasks = useTracklyStore((s) => s.tasks),
    habits = useTracklyStore((s) => s.habits),
    schedule = useTracklyStore((s) => s.schedule),
    preferences = useTracklyStore((s) => s.preferences),
    hydrate = useTracklyStore((s) => s.hydrate);
  const [status, setStatus] = useState<CloudStatus>('idle');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
  );
  const remote = useRef(false);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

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
    if (!configured || !user || !supabase) {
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
        const { data, error: restoreError } = await client
          .from('trackly_workspaces')
          .select('payload')
          .eq('user_id', user.id)
          .maybeSingle();
        if (!live) return;
        if (restoreError) {
          throw new Error(
            'Your cloud workspace could not be loaded. Your device copy is still available.',
          );
        }
        if (data?.payload) {
          remote.current = true;
          hydrate(data.payload);
        } else {
          const payload = { tasks: [], habits: [], schedule: [], preferences };
          const { error: insertError } = await client
            .from('trackly_workspaces')
            .upsert(
              { user_id: user.id, payload, updated_at: new Date().toISOString() },
              { onConflict: 'user_id' },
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
          remote.current = true;
          hydrate(payload.new.payload);
          setStatus('ready');
          window.setTimeout(() => {
            remote.current = false;
          }, 0);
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
  }, [configured, user?.id, hydrate, attempt]);

  useEffect(() => {
    if (status !== 'ready' || !user || !supabase || remote.current || !online) return;
    const client = supabase;
    const timer = window.setTimeout(async () => {
      const { error: saveError } = await client.from('trackly_workspaces').upsert(
        {
          user_id: user.id,
          payload: { tasks, habits, schedule, preferences },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );
      if (saveError) {
        setError('Your changes are saved on this device, but the cloud copy could not be updated.');
      } else {
        setError('');
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [status, user?.id, tasks, habits, schedule, preferences, online]);

  return (
    <CloudContext.Provider value={{ status, error, online, retry }}>
      {children}
    </CloudContext.Provider>
  );
}
