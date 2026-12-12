import React, { useCallback, useEffect, useState } from 'react';
import { SimulationBadge, StatusBadge } from '@excursions/ui-kit';
import { DEMO_IDS } from '@excursions/shared-types';

export const AdminOpsViews: React.FC<{
  tab: 'weather' | 'alerts' | 'legacy';
  bffUrl: string;
  token: string;
  refreshNonce: number;
  onDataChanged: () => void;
}> = ({ tab, bffUrl, token, refreshNonce, onDataChanged }) => {
  const [decisions, setDecisions] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [legacyStatus, setLegacyStatus] = useState<{ files: any[]; deadLetters: any[] }>({ files: [], deadLetters: [] });
  const [csvText, setCsvText] = useState('');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const headers = { Authorization: `Bearer ${token}` };
    const [dRes, aRes, alRes, lRes] = await Promise.all([
      fetch(`${bffUrl}/admin/weather/decisions`, { headers }),
      fetch(`${bffUrl}/admin/alerts`, { headers }),
      fetch(`${bffUrl}/admin/audit-logs`, { headers }),
      fetch(`${bffUrl}/admin/legacy/status`, { headers }),
    ]);
    if (dRes.ok) setDecisions(await dRes.json());
    if (aRes.ok) setAlerts(await aRes.json());
    if (alRes.ok) setAuditLogs(await alRes.json());
    if (lRes.ok) setLegacyStatus(await lRes.json());
  }, [bffUrl, token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshNonce]);

  const overrideDecision = async (decisionId: string, action: 'APPROVE_CANCEL' | 'KEEP_ACTIVE') => {
    setBusyMsg('Applying admin override...');
    await fetch(`${bffUrl}/admin/weather/decisions/${decisionId}/override`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, reason: `Admin manual review (${action})` }),
    });
    setBusyMsg(null);
    await loadAll();
    onDataChanged();
  };

  const evaluateMunnarSoft = async () => {
    setBusyMsg('Evaluating Munnar hike risk...');
    await fetch(`${bffUrl}/admin/weather/evaluate/${DEMO_IDS.departures.munnarSunrise}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ injectedFixture: 'MUNNAR_MIST_MODERATE', policyAutoCancel: false }),
    });
    setBusyMsg(null);
    await loadAll();
  };

  const uploadCsv = async () => {
    if (!csvText.trim()) return;
    setBusyMsg('Importing CSV batch...');
    await fetch(`${bffUrl}/admin/legacy/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ filename: `admin_upload_${Date.now()}.csv`, content: csvText }),
    });
    setCsvText('');
    setBusyMsg(null);
    await loadAll();
    onDataChanged();
  };

  if (tab === 'weather') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Admin Weather Safety &amp; AI Agent Ops</h2>
            <p className="text-xs text-slate-600">
              Deterministic per-tour thresholds + Tool-using AI (clearly distinguishes Recommended vs Executed).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void evaluateMunnarSoft()}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
          >
            Evaluate Munnar Hike (Soft Weather)
          </button>
        </div>

        {busyMsg && <p className="text-xs font-semibold text-emerald-700">{busyMsg}</p>}

        {decisions.map((dec) => (
          <article key={dec.id} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">{dec.tour_title}</h3>
                <p className="text-xs text-slate-500">{new Date(dec.created_at).toLocaleString()}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SimulationBadge mode={dec.agent_mode} modelName={dec.model_name} />
                <StatusBadge
                  label={`Recommended: ${dec.recommended_action} (${Math.round(dec.confidence * 100)}%)`}
                  tone={dec.recommended_action === 'CANCEL' ? 'rose' : 'amber'}
                />
                <StatusBadge
                  label={`Executed: ${dec.executed_action}`}
                  tone={dec.executed_action === 'CANCELLED' ? 'rose' : 'slate'}
                />
              </div>
            </div>

            <p className="text-sm text-slate-800 bg-stone-50 rounded-xl p-3 border border-slate-200">{dec.rationale}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <p className="font-bold text-slate-700 mb-1">Deterministic Risk &amp; Telemetry</p>
                <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-700">
                  {JSON.stringify({ weather: dec.weather_snapshot, risk: dec.risk_evaluation }, null, 2)}
                </pre>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <p className="font-bold text-slate-700 mb-1">Agent Tool Trace</p>
                <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-700 max-h-48 overflow-auto">
                  {JSON.stringify(dec.tool_calls, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-600">
                Admin Override: <strong>{dec.admin_override_action ?? 'None'}</strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void overrideDecision(dec.id, 'KEEP_ACTIVE')}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                >
                  Override: Keep Active
                </button>
                <button
                  type="button"
                  onClick={() => void overrideDecision(dec.id, 'APPROVE_CANCEL')}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800"
                >
                  Approve / Force Cancel
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    );
  }

  if (tab === 'alerts') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900">Operational Alerts (30-Min Missing Guide &amp; Weather)</h2>
          {alerts.length === 0 ? (
            <p className="text-sm text-slate-500">No active alerts yet. Use Demo Control Panel → Advance Clock.</p>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((a) => (
                <div key={a.id} data-testid="admin-alert-row" className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <div className="flex justify-between items-center">
                    <StatusBadge label={a.alert_type} tone="rose" />
                    <span className="text-xs text-slate-600">{new Date(a.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-1">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900">Immutable Audit Log</h2>
          <div className="space-y-2 max-h-96 overflow-auto">
            {auditLogs.map((l) => (
              <div key={l.id} className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-xs">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>{l.action} ({l.actor_role})</span>
                  <span>{new Date(l.created_at).toLocaleTimeString()}</span>
                </div>
                <p className="text-slate-600 font-mono mt-0.5">{l.target_type}: {l.target_id}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
        <h2 className="text-lg font-bold text-slate-900">Legacy Java Booking Office — CSV Sync &amp; Dead-Letter Queue</h2>
        <p className="text-xs text-slate-600">
          Files are deduplicated by SHA-256 checksum, rows upserted idempotently on <code>external_ref</code>, and malformed rows routed to <code>legacy_dead_letters</code>.
        </p>

        <textarea
          rows={4}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="Paste CSV (external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language)..."
          className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void uploadCsv()}
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold"
          >
            Import Pasted CSV
          </button>
          <a
            href={`${bffUrl}/admin/legacy/export`}
            onClick={async (e) => {
              e.preventDefault();
              const res = await fetch(`${bffUrl}/admin/legacy/export`, {
                headers: { Authorization: `Bearer ${token}` },
              });
              const text = await res.text();
              const blob = new Blob([text], { type: 'text/csv' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'reconciled_manifest.csv';
              a.click();
            }}
            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
          >
            Export Reconciled CSV
          </a>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Imported Files (SHA-256 Guard)</h3>
          {legacyStatus.files.map((f) => (
            <div key={f.id} className="rounded-xl bg-stone-50 border border-slate-200 p-3 text-xs">
              <p className="font-bold text-slate-800">{f.filename}</p>
              <p className="font-mono text-[10px] text-slate-500 truncate">sha256: {f.sha256}</p>
              <p className="mt-1 text-slate-700">
                Imported: <strong>{f.rows_imported}</strong> · Dead-letters: <strong className="text-rose-700">{f.rows_failed}</strong>
              </p>
            </div>
          ))}
        </section>

        <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Dead-Letter Log</h3>
          {legacyStatus.deadLetters.map((dl) => (
            <div key={dl.id} className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs">
              <p className="font-bold text-rose-900">{dl.filename} (Row {dl.row_number})</p>
              <p className="text-rose-800">{dl.error_reason}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
};
