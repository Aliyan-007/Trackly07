import { useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { supabase } from '../services/supabase';
import { useTracklyStore } from '../stores/useTracklyStore';
/** Creates a cloud workspace immediately after authenticated session restoration, then keeps it in sync. */
export function CloudSync() {
  const { user, configured } = useAuth();
  const tasks = useTracklyStore((s) => s.tasks),
    habits = useTracklyStore((s) => s.habits),
    schedule = useTracklyStore((s) => s.schedule),
    preferences = useTracklyStore((s) => s.preferences),
    hydrate = useTracklyStore((s) => s.hydrate);
  const [ready, setReady] = useState(false);
  const [resumeNonce, setResumeNonce] = useState(0);
  const remote = useRef(false);
  useEffect(() => {
    const recover = () => setResumeNonce((value) => value + 1);
    window.addEventListener('trackly:resume', recover);
    return () => window.removeEventListener('trackly:resume', recover);
  }, []);
  useEffect(() => {
    if (!configured || !user || !supabase) {
      setReady(false);
      return;
    }
    let live = true;
    const client = supabase;
    setReady(false);
    const bootstrap = async () => {
      const { data, error } = await client
        .from('trackly_workspaces')
        .select('payload')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!live) return;
      if (error) {
        console.error('Trackly cloud restore failed:', error.message);
        return;
      }
      if (data?.payload) {
        remote.current = true;
        hydrate(data.payload);
        setTimeout(() => {
          remote.current = false;
          setReady(true);
        }, 0);
      } else {
        const payload = { tasks: [], habits: [], schedule: [], preferences };
        const { error: insertError } = await client
          .from('trackly_workspaces')
          .upsert(
            { user_id: user.id, payload, updated_at: new Date().toISOString() },
            { onConflict: 'user_id' },
          );
        if (insertError) {
          console.error('Trackly cloud workspace creation failed:', insertError.message);
          return;
        }
        remote.current = true;
        hydrate(payload);
        setTimeout(() => {
          remote.current = false;
          setReady(true);
        }, 0);
      }
    };
    bootstrap();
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
          remote.current = true;
          hydrate(payload.new.payload);
          setTimeout(() => {
            remote.current = false;
          }, 0);
        },
      )
      .subscribe();
    return () => {
      live = false;
      client.removeChannel(channel);
    };
  }, [configured, user?.id, hydrate, resumeNonce]);
  useEffect(() => {
    if (!ready || !user || !supabase || remote.current) return;
    const client = supabase;
    const timer = window.setTimeout(async () => {
      const { error } = await client.from('trackly_workspaces').upsert(
        {
          user_id: user.id,
          payload: { tasks, habits, schedule, preferences },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );
      if (error) console.error('Trackly cloud save failed:', error.message);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [ready, user?.id, tasks, habits, schedule, preferences]);
  return null;
}
