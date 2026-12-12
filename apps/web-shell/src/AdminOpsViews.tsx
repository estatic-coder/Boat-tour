import React, { useCallback, useEffect, useState } from 'react';
import { Icon, SimulationBadge, StatusBadge } from '@excursions/ui-kit';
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
    const cancelledCount = decisions.filter((d) => d.executed_action === 'CANCELLED').length;
    const pendingCount = decisions.filter((d) => d.recommended_action !== 'PROCEED' && d.executed_action === 'NONE').length;

    return (
      <div className="space-y-6">
        {/* Header & KPI Strip */}
        <div className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-200 text-sky-800 flex items-center justify-center">
              <Icon name="rain" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-sky-700">Agentic Safety Operations</p>
              <h2 className="text-xl font-extrabold text-slate-900">Weather AI &amp; Risk Engine</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-2 text-xs">
              <span className="px-3 py-1.5 rounded-xl bg-stone-100 font-bold text-slate-700">
                {decisions.length} Evaluated
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-rose-50 font-bold text-rose-800">
                {cancelledCount} Auto-Cancelled
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-amber-50 font-bold text-amber-800">
                {pendingCount} Pending Review
              </span>
            </div>
            <button
              type="button"
              onClick={() => void evaluateMunnarSoft()}
              className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition"
            >
              Run Soft-Risk Check (Munnar)
            </button>
          </div>
        </div>

        {busyMsg && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-900">
            {busyMsg}
          </div>
        )}

        <div className="space-y-5">
          {decisions.map((dec) => {
            const wx = dec.weather_snapshot ?? {};
            const risk = dec.risk_evaluation ?? {};
            const riskScore = Number(risk.riskScore ?? 0);
            return (
              <article key={dec.id} className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">{dec.tour_title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{new Date(dec.created_at).toLocaleString()}</p>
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

                {/* Telemetry Gauges + Risk Meter */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Rain Rate</p>
                    <p className="text-base font-extrabold text-slate-900 mt-0.5">{wx.rainMmPerHr ?? 0} mm/h</p>
                  </div>
                  <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Wind Speed</p>
                    <p className="text-base font-extrabold text-slate-900 mt-0.5">{wx.windSpeedKnots ?? 0} kt</p>
                  </div>
                  <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Marine Swell</p>
                    <p className="text-base font-extrabold text-slate-900 mt-0.5">
                      {wx.waveHeightMeters !== null && wx.waveHeightMeters !== undefined ? `${wx.waveHeightMeters} m` : 'N/A'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Visibility</p>
                    <p className="text-base font-extrabold text-slate-900 mt-0.5">{wx.visibilityKm ?? '--'} km</p>
                  </div>
                  <div className="rounded-2xl bg-slate-900 text-white p-3 col-span-2 sm:col-span-1">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Deterministic Risk</p>
                    <p className="text-base font-black mt-0.5">{riskScore} / 100</p>
                    <div className="w-full h-1.5 bg-slate-700 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${riskScore >= 75 ? 'bg-rose-500' : riskScore >= 40 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                        style={{ width: `${Math.min(100, riskScore)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <p className="text-sm text-slate-800 bg-stone-50 rounded-2xl p-4 border border-slate-200/80 leading-relaxed">
                  {dec.rationale}
                </p>

                <details className="rounded-2xl bg-slate-950 text-slate-300 p-4 text-xs">
                  <summary className="cursor-pointer font-bold text-emerald-400 select-none">
                    Inspect Full Agent Tool Call Trace ({Array.isArray(dec.tool_calls) ? dec.tool_calls.length : 0} calls) &amp; Risk Payload
                  </summary>
                  <pre className="mt-3 whitespace-pre-wrap font-mono text-[11px] text-slate-300 max-h-60 overflow-auto">
                    {JSON.stringify({ riskEvaluation: risk, toolTrace: dec.tool_calls }, null, 2)}
                  </pre>
                </details>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    Admin Override: <strong className="text-slate-900">{dec.admin_override_action ?? 'None'}</strong>
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void overrideDecision(dec.id, 'KEEP_ACTIVE')}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                    >
                      Override: Keep Active
                    </button>
                    <button
                      type="button"
                      onClick={() => void overrideDecision(dec.id, 'APPROVE_CANCEL')}
                      className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shadow-sm"
                    >
                      Approve / Force Cancel
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  if (tab === 'alerts') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900">Operational Alerts</h2>
            <StatusBadge label={`${alerts.length} Active`} tone={alerts.length > 0 ? 'rose' : 'slate'} pulse={alerts.length > 0} />
          </div>
          {alerts.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No active alerts. Trigger <strong>+25m Clock (Missing Guide)</strong> in the Demo Control Dock.
            </p>
          ) : (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div key={a.id} data-testid="admin-alert-row" className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 space-y-1.5">
                  <div className="flex justify-between items-center">
                    <StatusBadge label={a.alert_type} tone="rose" />
                    <span className="text-xs font-mono text-rose-700">{new Date(a.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">Immutable Audit Log</h2>
          <div className="space-y-2.5 max-h-[28rem] overflow-auto pr-1">
            {auditLogs.map((l) => (
              <div key={l.id} className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3.5 text-xs">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>{l.action} · {l.actor_role}</span>
                  <span className="font-mono text-slate-500">{new Date(l.created_at).toLocaleTimeString()}</span>
                </div>
                <p className="text-slate-600 font-mono text-[11px] mt-1">{l.target_type}: {l.target_id}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-700">On-Premises Bridge</p>
            <h2 className="text-xl font-extrabold text-slate-900">Legacy Java Office · CSV Sync &amp; Dead-Letter Queue</h2>
          </div>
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
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 shadow-sm"
          >
            Export Reconciled CSV
          </a>
        </div>
        <p className="text-xs text-slate-600">
          Files are deduplicated via <code>SHA-256</code>, valid rows upserted idempotently on <code>external_ref</code>, and malformed rows routed to <code>legacy_dead_letters</code>.
        </p>

        <textarea
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="Paste CSV batch (external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language)..."
          className="w-full rounded-2xl border border-slate-300 p-3.5 text-xs font-mono bg-stone-50"
        />
        <button
          type="button"
          onClick={() => void uploadCsv()}
          className="px-4 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm"
        >
          Import Pasted CSV Batch
        </button>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">Imported Files (SHA-256 Dedupe)</h3>
          {legacyStatus.files.length === 0 ? (
            <p className="text-xs text-slate-500">No CSV files ingested yet. Click Java Legacy CSV Sync in the Demo Dock.</p>
          ) : (
            legacyStatus.files.map((f) => (
              <div key={f.id} className="rounded-2xl bg-stone-50 border border-slate-200 p-3.5 text-xs space-y-1">
                <p className="font-bold text-slate-900">{f.filename}</p>
                <p className="font-mono text-[10px] text-slate-500 truncate">sha256: {f.sha256}</p>
                <div className="flex gap-2 pt-1">
                  <StatusBadge label={`${f.rows_imported} Imported`} tone="emerald" />
                  <StatusBadge label={`${f.rows_failed} Rejected`} tone={f.rows_failed > 0 ? 'rose' : 'slate'} />
                </div>
              </div>
            ))
          )}
        </section>

        <section className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">Dead-Letter Log</h3>
          {legacyStatus.deadLetters.length === 0 ? (
            <p className="text-xs text-slate-500">Zero dead-letter errors.</p>
          ) : (
            legacyStatus.deadLetters.map((dl) => (
              <div key={dl.id} className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs space-y-1">
                <p className="font-bold text-rose-900">{dl.filename} · Row {dl.row_number}</p>
                <p className="text-rose-800">{dl.error_reason}</p>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
};
