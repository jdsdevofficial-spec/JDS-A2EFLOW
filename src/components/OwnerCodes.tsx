"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, KeyRound, Loader2, Plus, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";

type CodeRow = {
  id: string; codeHint: string; fullCode?: string; apiSlot: string; gateway: "cheapdev" | "a2e"; unit: "usd" | "credits";
  budget: number; remaining: number | null; note: string; status: "unused" | "redeemed" | "revoked";
  redeemedAt: string | null; createdAt: string; redeemedBy: string | null;
};
type ApiSlot = { name: string; configured: boolean };

const money = (amount: number) => `$${amount.toFixed(2)}`;
const displayBudget = (row: CodeRow) => row.unit === "usd" ? money(row.budget) : `${row.budget.toLocaleString()} credits`;

export function OwnerCodes() {
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [slots, setSlots] = useState<ApiSlot[]>([]);
  const [slot, setSlot] = useState("");
  const [gateway, setGateway] = useState<"cheapdev" | "a2e">("a2e");
  const [amount, setAmount] = useState("2000");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [issuedCodes, setIssuedCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/owner/codes", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load redeem codes.");
      setCodes(payload.codes ?? []);
      setSlots(payload.apiSlots ?? []);
      setSlot((current) => current || payload.apiSlots?.[0]?.name || "");
    } catch (cause: any) { setError(cause?.message ?? "Could not load redeem codes."); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const counts = useMemo(() => ({
    unused: codes.filter((code) => code.status === "unused").length,
    redeemed: codes.filter((code) => code.status === "redeemed").length,
    revoked: codes.filter((code) => code.status === "revoked").length,
  }), [codes]);

  const issue = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setCopied(false);
    try {
      const response = await fetch("/api/owner/codes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiSlot: slot, gateway, unit: gateway === "a2e" ? "credits" : "usd", amount, quantity, note }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not issue code.");
      const issued = (payload.codes ?? [{ code: payload.code, row: payload.row }]) as { code: string; row: CodeRow }[];
      setIssuedCodes((current) => [...current, ...issued.map((item) => item.code)]);
      setCodes((current) => [...issued.map((item) => item.row), ...current]);
      setNote("");
    } catch (cause: any) { setError(cause?.message ?? "Could not issue code."); }
    finally { setBusy(false); }
  };

  const revoke = async (code: CodeRow) => {
    if (!window.confirm(`Revoke this ${code.status === "redeemed" ? "redeemed access and remaining balance" : "code"}? This cannot be undone.`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/owner/codes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: code.id }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not revoke code.");
      await load();
    } catch (cause: any) { setError(cause?.message ?? "Could not revoke code."); }
    finally { setBusy(false); }
  };

  return <main className="min-h-screen bg-[#08090e] px-5 py-6 text-white sm:px-8">
    <div className="mx-auto max-w-6xl">
      <header className="mb-7 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"><ArrowLeft size={14} /> Canvas</Link>
          <h1 className="text-2xl font-semibold">Owner dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">Issue one-time access codes backed by server-held API keys. Keys never leave Vercel.</p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100"><ShieldAlert size={14} /> Budgets are enforced against verified pre-run quotes; provider charges can differ.</div>
      </header>

      {error && <div role="alert" className="mb-5 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</div>}

      <section className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {([["Unused codes", counts.unused], ["Redeemed", counts.redeemed], ["Revoked", counts.revoked]] as const).map(([label, value]) => <div key={label} className="rounded-xl border border-slate-800 bg-[#11131a] p-4"><div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div><div className="mt-2 text-2xl font-semibold">{value}</div></div>)}
      </section>

      <section className="mb-8 rounded-xl border border-slate-800 bg-[#11131a] p-4 sm:p-5">
        <h2 className="mb-4 flex items-center gap-2 font-semibold"><KeyRound size={16} className="text-violet-300" /> Issue redeem code</h2>
        <form onSubmit={issue} className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_.62fr_1.4fr_auto] md:items-end">
          <label className="block text-[10px] font-medium text-slate-400">API key slot
            <select value={slot} onChange={(event) => setSlot(event.target.value)} required className="mt-1 block h-10 w-full rounded-lg border border-slate-700 bg-[#0b0c12] px-2 text-sm text-white" disabled={!slots.length}>
              {slots.length ? slots.map((item) => <option key={item.name} value={item.name}>{item.name.toUpperCase()}</option>) : <option value="">No api1, api2… keys configured</option>}
            </select>
          </label>
          <label className="block text-[10px] font-medium text-slate-400">Provider / limit unit
            <select value={gateway} onChange={(event) => { const value = event.target.value as "cheapdev" | "a2e"; setGateway(value); setAmount(value === "a2e" ? "2000" : "10"); }} className="mt-1 block h-10 w-full rounded-lg border border-slate-700 bg-[#0b0c12] px-2 text-sm text-white">
              <option value="a2e">A2E.ai · credits</option><option value="cheapdev">Cheap.dev · USD</option>
            </select>
          </label>
          <label className="block text-[10px] font-medium text-slate-400">{gateway === "a2e" ? "Credit limit" : "USD limit"} (1–99,999 whole units)
            <input type="number" inputMode="numeric" min="1" max="99999" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} required className="mt-1 block h-10 w-full rounded-lg border border-slate-700 bg-[#0b0c12] px-2 text-sm text-white" />
          </label>
          <label className="block text-[10px] font-medium text-slate-400">Quantity (1–100)
            <input type="number" inputMode="numeric" min="1" max="100" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required className="mt-1 block h-10 w-full rounded-lg border border-slate-700 bg-[#0b0c12] px-2 text-sm text-white" />
          </label>
          <label className="block text-[10px] font-medium text-slate-400">Note (optional)
            <input maxLength={120} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Recipient or reason" className="mt-1 block h-10 w-full rounded-lg border border-slate-700 bg-[#0b0c12] px-2 text-sm text-white placeholder:text-slate-600" />
          </label>
          <button disabled={busy || !slot || !slots.length} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Issue</button>
        </form>
        {!slots.length && <p className="mt-3 text-xs text-amber-200">Add server-only Vercel environment variables named <code>api1</code>, <code>api2</code>, and so on. Their values are never returned to the browser.</p>}
        {issuedCodes.length > 0 && <div className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200">{issuedCodes.length} code{issuedCodes.length === 1 ? "" : "s"} issued — shown once</div>
            <button type="button" onClick={async () => { await navigator.clipboard.writeText(issuedCodes.join("\n")); setCopied(true); }} className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200/20 px-2.5 py-1.5 text-xs hover:bg-white/10"><Copy size={13} /> {copied ? "Copied all" : "Copy all"}</button>
          </div>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 xl:grid-cols-3">{issuedCodes.map((code) => <li key={code}><code className="block select-all overflow-x-auto rounded bg-black/30 px-2.5 py-2 font-mono text-sm tracking-wider">{code}</code></li>)}</ul>
          <p className="mt-2 text-[10px] text-emerald-100/80">Codes are encrypted at rest and remain available in this owner dashboard after refresh.</p>
        </div>}
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between"><h2 className="font-semibold">Redeem codes</h2><button type="button" onClick={() => void load()} className="text-xs text-slate-400 hover:text-white">Refresh</button></div>
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-[#11131a] text-[9px] uppercase tracking-wider text-slate-400"><tr><th className="px-3 py-3">Issued</th><th className="px-3 py-3">Code ref</th><th className="px-3 py-3">Note</th><th className="px-3 py-3">API</th><th className="px-3 py-3">Limit</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Redeemed by</th><th className="px-3 py-3">Action</th></tr></thead>
            <tbody>{codes.map((code) => <tr key={code.id} className="border-t border-slate-800/80">
              <td className="whitespace-nowrap px-3 py-3 text-slate-300">{new Date(code.createdAt).toLocaleDateString()}</td>
              <td className="whitespace-nowrap px-3 py-3 font-mono text-slate-300">{code.fullCode || <span className="text-amber-300" title="This code was issued before encrypted full-code storage was enabled and cannot be recovered.">Unavailable (legacy code)</span>}</td>
              <td className="max-w-40 truncate px-3 py-3 text-slate-300">{code.note || "—"}</td>
              <td className="px-3 py-3">{code.apiSlot.toUpperCase()} · {code.gateway === "a2e" ? "A2E" : "Cheap.dev"}</td>
              <td className="px-3 py-3">{code.remaining == null ? displayBudget(code) : code.unit === "usd" ? `${money(code.remaining)} / ${money(code.budget)}` : `${code.remaining.toLocaleString()} / ${code.budget.toLocaleString()} cr`}</td>
              <td className="px-3 py-3"><span className={code.status === "unused" ? "text-emerald-300" : code.status === "redeemed" ? "text-cyan-300" : "text-red-300"}>{code.status}</span></td>
              <td className="px-3 py-3 text-slate-400">{code.redeemedBy || "—"}</td>
              <td className="px-3 py-3">{code.status !== "revoked" && <button type="button" disabled={busy} onClick={() => void revoke(code)} title="Revoke code or remaining access" className="inline-flex items-center gap-1 text-red-300 hover:text-red-200 disabled:opacity-50"><Trash2 size={12} /> Revoke</button>}</td>
            </tr>)}
            {!codes.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">No redeem codes yet.</td></tr>}</tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] text-slate-500">Full codes are displayed without masking when available. Legacy codes issued before encrypted storage was enabled cannot be recovered. Unused or redeemed codes can be revoked; revoking a redeemed code disables its remaining balance.</p>
      </section>
    </div>
  </main>;
}
