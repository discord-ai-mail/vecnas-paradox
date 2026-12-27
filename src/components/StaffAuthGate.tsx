import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { getRegistryClient, verifyEventHeadAccess } from '../lib/supabaseClients';

interface StaffAuthGateProps {
  title: string;
  subtitle: string;
  onReturnPortal: () => void;
  children: (props: { user: User; onSignOut: () => Promise<void> }) => ReactNode;
}

export function StaffAuthGate({
  title,
  subtitle,
  onReturnPortal,
  children,
}: StaffAuthGateProps) {
  const [checking, setChecking] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const client = getRegistryClient();
        const { data } = await client.auth.getSession();
        const currentUser = data.session?.user ?? null;
        if (!currentUser) {
          if (!cancelled) {
            setUser(null);
            setChecking(false);
          }
          return;
        }
        const verified = await verifyEventHeadAccess(currentUser);
        if (!cancelled) {
          if (verified.ok) {
            setUser(currentUser);
            setError(null);
          } else {
            setUser(null);
            setError(verified.error || 'Access denied.');
          }
        }
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your Event-Head email and password.');
      return;
    }

    setSigningIn(true);
    try {
      const client = getRegistryClient();
      const { data, error: signInErr } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr || !data.user) {
        setError(signInErr?.message || 'Sign-in failed.');
        return;
      }

      const verified = await verifyEventHeadAccess(data.user);
      if (!verified.ok) {
        await client.auth.signOut();
        setError(verified.error || 'Account is not authorized as an Event Head.');
        return;
      }

      setUser(data.user);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach authentication service.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    const client = getRegistryClient();
    await client.auth.signOut();
    setUser(null);
    setError(null);
  };

  if (checking) {
    return (
      <main className="relative z-10 mx-auto max-w-md px-4 py-24 text-center">
        <p className="font-mono text-sm text-[#94A3B8]">Verifying official access...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="relative z-10 mx-auto max-w-md px-4 py-20">
        <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-7 shadow-2xl">
          <div className="flex items-center gap-3 text-[#E71D36]">
            <ShieldAlert className="h-5 w-5" />
            <span className="font-mono text-xs uppercase tracking-[0.18em]">
              Restricted Access
            </span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-[#F8FAFC]">{title}</h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">{subtitle}</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="staff-email" className="block text-xs font-medium text-[#CBD5E1]">
                Event-Head Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="head@af2k27.edu"
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#E71D36] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="staff-password" className="block text-xs font-medium text-[#CBD5E1]">
                Password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#E71D36] focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-[#E71D36]/40 bg-[#E71D36]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full cursor-pointer rounded-lg bg-[#E71D36] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#c8182e] disabled:opacity-50"
            >
              {signingIn ? 'Verifying Access...' : 'Sign In'}
            </button>
          </form>

          <button
            type="button"
            onClick={onReturnPortal}
            className="mt-5 inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#94A3B8] transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Participant Check-In</span>
          </button>
        </div>
      </main>
    );
  }

  return <>{children({ user, onSignOut: handleSignOut })}</>;
}
