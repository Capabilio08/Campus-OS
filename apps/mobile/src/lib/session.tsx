import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchMe, type College } from './api';
import { supabase } from './supabase';

interface Ctx {
  loading: boolean;
  session: Session | null;
  colleges: College[];
  college: College | null;
  selectCollege: (id: string) => void;
  error: string | null;
}
const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [colleges, setColleges] = useState<College[]>([]);
  const [collegeId, setCollegeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) { setColleges([]); setCollegeId(null); setError(null); return; }
    fetchMe()
      .then((me) => { setColleges(me.colleges); setCollegeId((cur) => cur ?? (me.colleges.length === 1 ? me.colleges[0].collegeId : null)); setError(null); })
      .catch((e: Error) => setError(e.message));
  }, [userId]);

  const value = useMemo<Ctx>(() => ({
    loading: !ready,
    session,
    colleges,
    college: colleges.find((c) => c.collegeId === collegeId) ?? null,
    selectCollege: setCollegeId,
    error,
  }), [ready, session, colleges, collegeId, error]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession(): Ctx {
  const ctx = useContext(SessionCtx);
  if (!ctx) throw new Error('useSession outside SessionProvider');
  return ctx;
}
