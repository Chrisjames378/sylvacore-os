import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";

type BillingConfig = {
  configured: boolean;
  currency?: string;
  amount?: string;
  planName?: string;
  intervalUnit?: string;
  intervalCount?: number;
  environment?: "sandbox" | "live";
  missing?: string[];
  error?: string;
};
type SubscriptionStatus = {
  subscriptionId: string;
  status: string;
  currency: string;
  nextBillingTime?: string | null;
};

function intervalLabel(unit = "MONTH", count = 1) {
  const labels: Record<string, string> = { DAY: "day", WEEK: "week", MONTH: "month", YEAR: "year" };
  const label = labels[unit] || unit.toLowerCase();
  return count === 1 ? label : `${count} ${label}s`;
}

export function PayPalSubscriptionPanel({ user, authReady, onSignIn }: { user: User | null; authReady: boolean; onSignIn: () => Promise<void> }) {
  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const loadConfig = useCallback(async () => {
    try {
      const response = await fetch("/api/paypal/config");
      const data = (await response.json()) as BillingConfig;
      setConfig(data);
    } catch {
      setConfig({ configured: false, currency: "USD", error: "Unable to reach PayPal billing service." });
    }
  }, []);

  const verifyReturnedSubscription = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const subscriptionId = params.get("subscription_id");
    if (!subscriptionId || !user) return;
    setLoading(true);
    setMessage("Verifying your PayPal subscription with PayPal…");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/paypal/subscriptions/${encodeURIComponent(subscriptionId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json()) as SubscriptionStatus & { error?: string };
      if (!response.ok) throw new Error(data.error || "Subscription verification failed.");
      setSubscription(data);
      setMessage(data.status === "ACTIVE" ? "Your subscription is active." : `PayPal reports: ${data.status}.`);
      params.delete("subscription_id");
      params.delete("ba_token");
      params.delete("paypal");
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not verify your subscription.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void loadConfig(); }, [loadConfig]);
  useEffect(() => {
    if (!authReady || !user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("subscription_id")) { void verifyReturnedSubscription(); return; }
    let active = true;
    void user.getIdToken().then((token) => fetch("/api/paypal/subscriptions/current", { headers: { Authorization: `Bearer ${token}` } }))
      .then(async (response) => response.ok ? (await response.json()) as { subscription?: SubscriptionStatus | null } : null)
      .then((data) => { if (active && data?.subscription?.subscriptionId) setSubscription(data.subscription); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [authReady, user, verifyReturnedSubscription]);
  useEffect(() => {
    if (authReady && user) void verifyReturnedSubscription();
    if (new URLSearchParams(window.location.search).get("paypal") === "cancelled") {
      setMessage("Checkout was cancelled. No subscription was started.");
    }
  }, [authReady, user, verifyReturnedSubscription]);

  const startSubscription = async () => {
    if (!user) {
      setMessage("Sign in with Google before starting a subscription.");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/paypal/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const data = (await response.json()) as { approvalUrl?: string; error?: string };
      if (!response.ok || !data.approvalUrl) throw new Error(data.error || "Unable to start PayPal checkout.");
      window.location.assign(data.approvalUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to start PayPal checkout.");
      setLoading(false);
    }
  };

  return (
    <section id="subscriptions" className="rounded-2xl border border-[#DCE2DD] bg-white p-6 md:p-8 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em] text-[#0D6E4E]">Billing & access</div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#101813]">SylvaCore subscription</h2>
          <p className="max-w-2xl text-sm leading-6 text-[#526358]">Secure recurring billing through PayPal. Subscription prices and billing intervals are read from the active PayPal plan and charged in US dollars.</p>
        </div>
        <div className="rounded-lg border border-[#DCE2DD] bg-[#F6F8F6] px-3 py-2 text-xs font-mono text-[#425248]">USD · PayPal</div>
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center rounded-xl bg-[#F6F8F6] p-5">
        <div>
          <div className="text-sm font-semibold text-[#101813]">{config?.planName || "SylvaCore Pro"}</div>
          {config?.configured && config.amount ? (
            <div className="mt-1 text-3xl font-semibold tabular-nums text-[#0D6E4E]">
              ${Number(config.amount).toFixed(2)} <span className="text-sm font-medium text-[#526358]">USD / {intervalLabel(config.intervalUnit, config.intervalCount)}</span>
            </div>
          ) : (
            <div className="mt-1 text-sm text-[#526358]">PayPal plan setup is required before checkout can be enabled.</div>
          )}
          <div className="mt-2 text-xs text-[#6B7D72]">Cancel and manage recurring payments in your PayPal account.</div>
        </div>
        <button type="button" onClick={startSubscription} disabled={loading || (!user && !authReady) || Boolean(user && !config?.configured)} onClick={user ? startSubscription : onSignIn}
          className="rounded-lg bg-[#0D6E4E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#09583D] disabled:cursor-not-allowed disabled:opacity-45">
          {loading ? "Connecting…" : user ? "Subscribe with PayPal" : "Sign in with Google"}
        </button>
      </div>
      {!user && authReady && <p className="text-xs text-[#8A5B16]">Google sign-in is required so the subscription is securely linked to your SylvaCore account.</p>}
      {config?.environment && <p className="text-[11px] font-mono uppercase tracking-wider text-[#6B7D72]">PayPal {config.environment} environment</p>}
      {config?.missing && config.missing.length > 0 && <p className="text-xs text-[#8A5B16]">Billing setup pending: {config.missing.join(", ")} must be configured as encrypted Vercel environment variables.</p>}
      {config?.error && <p className="text-xs text-[#A33B32]">{config.error}</p>}
      {subscription && <div className="rounded-lg border border-[#DCE2DD] p-4 text-sm"><div className="font-semibold text-[#101813]">Subscription status: {subscription.status}</div><div className="mt-1 text-xs text-[#526358]">Reference: {subscription.subscriptionId}</div>{subscription.nextBillingTime && <div className="mt-1 text-xs text-[#526358]">Next billing: {new Date(subscription.nextBillingTime).toLocaleString()}</div>}</div>}
      {message && <p role="status" className="text-sm text-[#425248]">{message}</p>}
      <p className="text-[11px] leading-5 text-[#7A887F]">Checkout is subject to PayPal’s terms and SylvaCore’s subscription terms. No charge is made until you approve the recurring payment on PayPal.</p>
    </section>
  );
}
