import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";

type SupabaseStatus = {
  configured: boolean;
  connected: boolean;
  schemaReady?: boolean;
  missing?: string[];
  error?: string | null;
  detail?: string;
};

export function SupabaseIntegrationPanel({ user, authReady, onSignIn }: {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
}) {
  const [status, setStatus] = useState<SupabaseStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    if (!user) { setStatus(null); return; }
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/supabase/status", { headers: { Authorization: "Bearer " + token } });
      setStatus((await response.json()) as SupabaseStatus);
    } catch {
      setStatus({ configured: false, connected: false, error: "Unable to reach the Supabase integration endpoint." });
    }
  }, [user]);

  useEffect(() => { if (authReady && user) void refresh(); }, [authReady, user, refresh]);

  const testWrite = async () => {
    if (!user) { await onSignIn(); return; }
    setBusy(true);
    setMessage("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/supabase/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ eventType: "integration_test", payload: { source: "SylvaCore integration panel", testedAt: new Date().toISOString() } }),
      });
      const data = (await response.json()) as { saved?: boolean; error?: string };
      if (!response.ok || !data.saved) throw new Error(data.error || "Supabase test write failed.");
      setMessage("Connection and authenticated database write verified.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Supabase test failed.");
    } finally { setBusy(false); }
  };

  return (
    <section id="supabase-integration" className="rounded-2xl border border-[#DCE2DD] bg-white p-6 md:p-8 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#0D6E4E]">Database integration</div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#101813]">Supabase Postgres</h2>
          <p className="max-w-2xl text-sm leading-6 text-[#526358]">Server-side workspace event storage protected by Firebase identity verification and row-level security.</p>
        </div>
        <div className="rounded-lg border border-[#DCE2DD] bg-[#F6F8F6] px-3 py-2 text-xs font-mono text-[#425248]">Postgres · RLS</div>
      </div>
      <div className="rounded-xl bg-[#F6F8F6] p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#101813]">
          <span className={status?.connected ? "h-2 w-2 rounded-full bg-emerald-600" : "h-2 w-2 rounded-full bg-amber-500"} />
          {status?.connected ? "Supabase connected — schema ready" : status?.configured ? "Supabase configured — schema pending" : "Supabase setup required"}
        </div>
        <p className="text-xs leading-5 text-[#526358]">{status?.connected ? "The SylvaCore events table is reachable. Run a signed-in test write to verify persistence." : status?.error || (status?.missing?.length ? "Missing server variables: " + status.missing.join(", ") : "Sign in and configure the selected Supabase project to verify the connection.")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={testWrite} disabled={busy || (!user && !authReady) || Boolean(user && !status?.connected)}
          className="rounded-lg bg-[#0D6E4E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#09583D] disabled:cursor-not-allowed disabled:opacity-45">
          {busy ? "Testing…" : user ? "Test Supabase database" : "Sign in with Google"}
        </button>
        <button type="button" onClick={() => void refresh()} disabled={!user || busy}
          className="rounded-lg border border-[#DCE2DD] px-4 py-3 text-sm font-semibold text-[#425248] disabled:opacity-45">Refresh status</button>
      </div>
      {message && <p role="status" className="text-sm text-[#425248]">{message}</p>}
      <p className="text-[11px] leading-5 text-[#7A887F]">Supabase secret keys remain server-side. Browser clients cannot directly access this integration table.</p>
    </section>
  );
}
