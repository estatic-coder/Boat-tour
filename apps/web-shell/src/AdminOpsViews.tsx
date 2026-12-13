import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DEMO_IDS, type BookingResponse } from '@excursions/shared-types';
import {
  Button,
  DecisionReceipt,
  EmptyState,
  ErrorState,
  Icon,
  RecoveryStat,
  SimulationBadge,
  StatusChip,
  createApiClient,
  type DecisionReceiptDto,
  type GuideReplacementDto,
  type RecoveryMetricsDto,
  type VerifyChainResponseDto,
} from '@excursions/ui-kit';

export const AdminOpsViews: React.FC<{
  tab: 'weather' | 'alerts' | 'legacy';
  bffUrl: string;
  token: string;
  refreshNonce: number;
  onDataChanged: () => void;
}> = ({ tab, bffUrl, token, refreshNonce, onDataChanged }) => {
  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

  const [decisions, setDecisions] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [sinkMessages, setSinkMessages] = useState<any[]>([]);
  const [legacyStatus, setLegacyStatus] = useState<{ files: any[]; deadLetters: any[] }>({ files: [], deadLetters: [] });
  const [csvText, setCsvText] = useState('');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<RecoveryMetricsDto | null>(null);
  const [chainResult, setChainResult] = useState<VerifyChainResponseDto | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<DecisionReceiptDto | null>(null);
  const [replacements, setReplacements] = useState<GuideReplacementDto[]>([]);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [dList, aList, alList, bList, sinkList, lStatus, recData, repList] = await Promise.all([
        api.listAdminWeatherDecisions(),
        api.listAdminAlerts(),
        api.listAuditLogs(),
        api.listBookings({ id: DEMO_IDS.users.adminPriya, email: 'admin@keralatours.demo', fullName: 'Priya Varma', role: 'ADMIN' }),
        api.listSinkMessages(),
        api.getLegacyStatus(),
        api.getRecoveryMetrics().catch(() => null),
        api.listGuideReplacements(DEMO_IDS.departures.trivandrumMissingGuide).catch(() => []),
      ]);
      setDecisions(dList);
      setAlerts(aList);
      setAuditLogs(alList);
      setBookings(bList);
      setSinkMessages(sinkList);
      setLegacyStatus(lStatus);
      if (recData) setRecovery(recData);
      setReplacements(repList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin operations data');
    }
  }, [api]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshNonce]);

  const overrideDecision = async (decisionId: string, action: 'APPROVE_CANCEL' | 'KEEP_ACTIVE') => {
    setBusyMsg('Applying admin override...');
    try {
      await api.overrideDecision(decisionId, action, `Admin manual review (${action})`);
      setBusyMsg(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setBusyMsg(null);
      setError(err instanceof Error ? err.message : 'Override failed');
    }
  };

  const evaluateMunnar = async (scenario: 'RAIN' | 'HIGH_WIND' | 'CLEAR') => {
    setBusyMsg(`Evaluating Munnar (${scenario})...`);
    try {
      await api.evaluateWeather(DEMO_IDS.departures.munnarSunrise, scenario);
      setBusyMsg(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setBusyMsg(null);
      setError(err instanceof Error ? err.message : 'Evaluation failed');
    }
  };

  const uploadCsv = async () => {
    if (!csvText.trim()) return;
    setBusyMsg('Importing CSV batch...');
    try {
      await api.importLegacyCsv(`admin_upload_${Date.now()}.csv`, csvText);
      setCsvText('');
      setBusyMsg(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setBusyMsg(null);
      setError(err instanceof Error ? err.message : 'CSV import failed');
    }
  };

  if (tab === 'weather') {
    const cancelledCount = decisions.filter((d) => d.executed_action === 'CANCELLED').length;
    const pendingCount = decisions.filter((d) => d.recommended_action !== 'PROCEED' && d.executed_action === 'NONE').length;

    return (
      <div className="space-y-6">
        <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[var(--bg-surface-warm)] border border-[var(--border-soft)] text-[var(--primary)] flex items-center justify-center">
              <Icon name="rain" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--lagoon-text)]">Agentic Safety Operations</p>
              <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Weather AI &amp; Risk Engine</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <StatusChip label={`${decisions.length} Evaluated`} tone="slate" />
            <StatusChip label={`${cancelledCount} Executed`} tone="rose" />
            <StatusChip label={`${pendingCount} Pending`} tone="amber" />
            <Button size="sm" variant="secondary" onClick={() => void evaluateMunnar('CLEAR')}>
              Check Munnar (CLEAR)
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const res = await api.verifyDecisionChain(false);
                setChainResult(res);
              }}
            >
              Verify Hash Chain (F3)
            </Button>
          </div>
        </div>

        {/* F6 Smart Waitlist & Revenue Recovery Dashboard */}
        {recovery && (
          <section data-testid="f6-recovery-dashboard" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                Smart Waitlist &amp; Disruption Recovery (F6)
              </h3>
              <StatusChip label="SEEDED DEMO METRICS" tone="amber" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <RecoveryStat
                label="Retained Revenue"
                value={`${recovery.retainedRevenuePct}%`}
                caption={`${recovery.cancellations} weather event(s) mitigated`}
                tone="go"
              />
              <RecoveryStat
                label="Waitlist Seats Refilled"
                value={`${recovery.seatsRefilled ?? 0}`}
                caption={`${(recovery.waitlistEntries ?? []).length} guest(s) in queue`}
                tone="primary"
              />
              <RecoveryStat
                label="Refunds Avoided"
                value={`₹${(recovery.refundsAvoidedInr ?? 0).toLocaleString()}`}
                caption={`₹${(recovery.refundsIssuedInr ?? 0).toLocaleString()} refunded directly`}
                tone="accent"
              />
            </div>
          </section>
        )}

        {/* F3 Decision Hash-Chain Verification Output */}
        {chainResult && (
          <div
            data-testid="f3-chain-result"
            className={`rounded-2xl border-2 p-4 flex flex-wrap items-center justify-between gap-3 text-xs ${
              chainResult.valid
                ? 'bg-[var(--go-surface)] border-[var(--go)] text-[var(--go-ink-on-surface)]'
                : 'bg-[var(--danger-surface)] border-[var(--danger-graphic)] text-[var(--danger-ink-on-surface)]'
            }`}
          >
            <div>
              <p className="font-extrabold">
                {chainResult.valid
                  ? `SHA-256 Hash Chain Verified (${chainResult.entriesChecked} audit entries intact)`
                  : `Hash Chain Broken at ${chainResult.brokenAtDecisionId}`}
              </p>
              {chainResult.recomputedTipHash && (
                <p className="font-mono text-[10px] mt-0.5 break-all">Tip Hash: {chainResult.recomputedTipHash}</p>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const tampered = await api.verifyDecisionChain(true);
                  setChainResult(tampered);
                }}
              >
                Test Tamper Alert
              </Button>
            </div>
          </div>
        )}

        {activeReceipt && (
          <DecisionReceipt
            decisionId={activeReceipt.decisionId ?? ''}
            agentMode={activeReceipt.agentMode ?? 'SIMULATION'}
            action={activeReceipt.decisionAction ?? 'RECOMMENDED'}
            hash={activeReceipt.hash}
            prevHash={activeReceipt.prevHash}
            chainVerified={activeReceipt.chainValid}
            rationale={activeReceipt.rationale ?? 'Decision recorded in immutable audit chain.'}
          />
        )}

        {error && <ErrorState message={error} onRetry={() => void loadAll()} />}
        {busyMsg && (
          <div className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go)]/40 px-4 py-2.5 text-xs font-bold text-[var(--go-ink-on-surface)]">
            {busyMsg}
          </div>
        )}

        {decisions.length === 0 ? (
          <EmptyState title="No weather evaluations recorded yet" subtitle="Use the Demo Control Panel to inject weather." />
        ) : (
          <div className="space-y-5">
            {decisions.map((dec) => {
              const wx = dec.weather_snapshot ?? {};
              const risk = dec.risk_evaluation ?? {};
              const riskScore = Number(risk.riskScore ?? 0);
              const decisionAction =
                dec.admin_override_action
                  ? 'OVERRIDDEN'
                  : dec.executed_action === 'CANCELLED'
                    ? 'EXECUTED'
                    : 'RECOMMENDED';

              return (
                <article key={dec.id} className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">{dec.tour_title}</h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">{new Date(dec.created_at).toLocaleString()}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SimulationBadge mode={dec.agent_mode} modelName={dec.model_name} />
                      <StatusChip
                        label={`Action: ${decisionAction}`}
                        tone={decisionAction === 'EXECUTED' ? 'rose' : decisionAction === 'OVERRIDDEN' ? 'sky' : 'amber'}
                      />
                      <StatusChip
                        label={`Recommended: ${dec.recommended_action} (${Math.round((dec.confidence ?? 0.8) * 100)}%)`}
                        tone={dec.recommended_action === 'CANCEL' ? 'rose' : 'slate'}
                      />
                    </div>
                  </div>

                  {/* Forecast Telemetry & Threshold Breaches */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                      <p className="text-[10px] font-bold uppercase text-slate-600">Rain Rate</p>
                      <p className="text-base font-extrabold text-slate-900 mt-0.5">{wx.rainMmPerHr ?? 0} mm/h</p>
                    </div>
                    <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                      <p className="text-[10px] font-bold uppercase text-slate-600">Wind Speed</p>
                      <p className="text-base font-extrabold text-slate-900 mt-0.5">{wx.windSpeedKnots ?? 0} kt</p>
                    </div>
                    <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                      <p className="text-[10px] font-bold uppercase text-slate-600">Marine Swell</p>
                      <p className="text-base font-extrabold text-slate-900 mt-0.5">
                        {wx.waveHeightMeters !== null && wx.waveHeightMeters !== undefined ? `${wx.waveHeightMeters} m` : 'N/A'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3">
                      <p className="text-[10px] font-bold uppercase text-slate-600">Visibility</p>
                      <p className="text-base font-extrabold text-slate-900 mt-0.5">{wx.visibilityKm ?? '--'} km</p>
                    </div>
                    <div className="rounded-2xl bg-slate-900 text-white p-3 col-span-2 sm:col-span-1">
                      <p className="text-[10px] font-bold uppercase text-slate-300">Risk Score</p>
                      <p className="text-base font-black mt-0.5">{riskScore} / 100</p>
                      <div className="w-full h-1.5 bg-slate-700 rounded-full mt-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${riskScore >= 75 ? 'bg-rose-500' : riskScore >= 40 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                          style={{ width: `${Math.min(100, riskScore)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {Array.isArray(risk.breachedRules) && risk.breachedRules.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {risk.breachedRules.map((rule: string) => (
                        <StatusChip key={rule} label={rule} tone="rose" />
                      ))}
                    </div>
                  )}

                  <p className="text-sm text-slate-800 bg-stone-50 rounded-2xl p-4 border border-slate-200/80 leading-relaxed">
                    <strong>Reasoning Log:</strong> {dec.rationale}
                  </p>

                  {/* Tool-call timeline (inputs and outputs) */}
                  <div className="rounded-2xl bg-slate-950 text-slate-200 p-4 space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      Tool-Call Timeline ({Array.isArray(dec.tool_calls) ? dec.tool_calls.length : 0})
                    </p>
                    <div className="space-y-2">
                      {(dec.tool_calls ?? []).map((tc: any, idx: number) => (
                        <div key={idx} className="rounded-xl bg-slate-900 border border-slate-800 p-3 text-[11px] font-mono">
                          <p className="text-amber-300 font-bold">{idx + 1}. {tc.tool}</p>
                          <p className="text-slate-400 mt-0.5">in: {JSON.stringify(tc.input)}</p>
                          <p className="text-emerald-300 mt-0.5">out: {JSON.stringify(tc.output)}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <span className="text-xs text-slate-600">
                      Admin Override: <strong className="text-slate-900">{dec.admin_override_action ?? 'None'}</strong>
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          const r = await api.getDecisionReceipt(dec.id);
                          setActiveReceipt(r);
                        }}
                      >
                        Receipt (F3)
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => void overrideDecision(dec.id, 'KEEP_ACTIVE')}>
                        Reject / Keep Active
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => void overrideDecision(dec.id, 'APPROVE_CANCEL')}>
                        Approve / Force Cancel
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (tab === 'alerts') {
    return (
      <div className="space-y-6">
        {error && <ErrorState message={error} onRetry={() => void loadAll()} />}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">Missing-Guide &amp; Risk Alerts</h2>
              <StatusChip label={`${alerts.length} Alerts`} tone={alerts.length > 0 ? 'rose' : 'slate'} pulse={alerts.length > 0} />
            </div>
            {alerts.length === 0 ? (
              <EmptyState title="No active alerts" subtitle="Use Trigger Missing-Guide Alert in the Demo Control Panel." />
            ) : (
              <div className="space-y-3">
                {alerts.map((a) => (
                  <div key={a.id} data-testid="admin-alert-row" className="rounded-2xl border border-[var(--danger-graphic)]/40 bg-[var(--danger-surface)] p-4 space-y-1.5">
                    <div className="flex justify-between items-center">
                      <StatusChip label={a.alert_type} tone="rose" />
                      <span className="text-xs font-mono text-[var(--danger-ink-on-surface)]">{new Date(a.created_at).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{a.message}</p>
                  </div>
                ))}
              </div>
            )}

            {/* F7 Guide No-Show Recovery Recommendations */}
            {replacements.length > 0 && (
              <div data-testid="f7-guide-replacements" className="pt-3 border-t border-[var(--border-soft)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--primary)]">
                    Replacement Guide Recommendations (F7)
                  </h3>
                  <StatusChip label="Admin Approval Required" tone="amber" />
                </div>
                {replacements.map((rep) => (
                  <div
                    key={rep.recommendationId}
                    className="rounded-2xl bg-[var(--bg-surface-subtle)] border border-[var(--border-soft)] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[var(--text-primary)]">
                        {rep.guideName} ({rep.matchScore}% match · {rep.languages.join('/').toUpperCase()})
                      </p>
                      <p className="text-[var(--text-muted)] mt-0.5">{rep.reason}</p>
                    </div>
                    {rep.status === 'APPROVED' ? (
                      <StatusChip label="APPROVED" tone="emerald" />
                    ) : (
                      <Button
                        size="sm"
                        onClick={async () => {
                          await api.approveGuideReplacement(rep.departureId, rep.recommendationId);
                          await loadAll();
                          onDataChanged();
                        }}
                      >
                        Approve Replacement
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">Immutable Audit Log</h2>
            <div className="space-y-2.5 max-h-96 overflow-auto pr-1">
              {auditLogs.map((l) => (
                <div key={l.id} className="rounded-2xl bg-stone-50 border border-slate-200/80 p-3.5 text-xs">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>{l.action} · {l.actor_role}</span>
                    <span className="font-mono text-slate-600">{new Date(l.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-slate-700 font-mono text-[11px] mt-1">{l.target_type}: {l.target_id}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Bookings Table & Mock SMS/Email Sink */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">Bookings Ledger ({bookings.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-2 pr-3">Tour</th>
                    <th className="py-2 pr-3">Seats</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{b.tourTitle ?? b.departureId.slice(0, 8)}</td>
                      <td className="py-2.5 pr-3">{b.seats}</td>
                      <td className="py-2.5 pr-3">₹{b.totalInr}</td>
                      <td className="py-2.5">
                        <StatusChip label={b.status} tone={b.status === 'CONFIRMED' ? 'emerald' : b.status === 'CANCELLED' ? 'rose' : 'sky'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">Mock SMS / Email Sink</h2>
              <StatusChip label="Mock Sink" tone="amber" />
            </div>
            {sinkMessages.length === 0 ? (
              <p className="text-xs text-slate-600">No outbound mock messages in current mode.</p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-auto">
                {sinkMessages.map((m) => (
                  <div key={m.id} className="rounded-2xl bg-stone-50 border border-slate-200 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <StatusChip label={m.channel} tone="sky" />
                      <span className="text-slate-600 font-mono">{new Date(m.sentAt).toLocaleTimeString()}</span>
                    </div>
                    <p className="font-bold text-slate-900">{m.subject} → {m.recipient}</p>
                    <p className="text-slate-700">{m.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && <ErrorState message={error} onRetry={() => void loadAll()} />}
      <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-800">On-Premises Bridge</p>
          <h2 className="text-xl font-extrabold text-slate-900">Legacy Java Office · CSV Import &amp; Dead-Letter Log</h2>
          <p className="text-xs text-slate-600 mt-1">
            Deduplicates files by <code>SHA-256</code>, upserts valid bookings idempotently on <code>external_ref</code>, and routes rejected rows to <code>legacy_dead_letters</code>.
          </p>
        </div>

        <textarea
          aria-label="CSV batch input"
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="Paste CSV batch (external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language)..."
          className="w-full rounded-2xl border border-slate-300 p-3.5 text-xs font-mono bg-stone-50"
        />
        <Button onClick={() => void uploadCsv()}>Import CSV Batch</Button>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">Files Processed ({legacyStatus.files.length})</h3>
          {legacyStatus.files.map((f) => (
            <div key={f.id} className="rounded-2xl bg-stone-50 border border-slate-200 p-3.5 text-xs space-y-1">
              <p className="font-bold text-slate-900">{f.filename}</p>
              <p className="font-mono text-[10px] text-slate-600 truncate">sha256: {f.sha256}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <StatusChip label={`${f.rows_imported} Imported`} tone="emerald" />
                <StatusChip label={`${f.rows_failed} Rejected`} tone={f.rows_failed > 0 ? 'rose' : 'slate'} />
              </div>
            </div>
          ))}
        </section>

        <section className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">Dead-Letter Rows ({legacyStatus.deadLetters.length})</h3>
          {legacyStatus.deadLetters.length === 0 ? (
            <p className="text-xs text-slate-600">Zero dead-letter errors.</p>
          ) : (
            legacyStatus.deadLetters.map((dl) => (
              <div key={dl.id} className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs space-y-1">
                <p className="font-bold text-rose-950">{dl.filename} · Row {dl.row_number}</p>
                <p className="text-rose-800">{dl.error_reason}</p>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
};
