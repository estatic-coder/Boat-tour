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
  type VoiceCampaignDto,
} from '@excursions/ui-kit';

export const AdminOpsViews: React.FC<{
  tab: 'weather' | 'alerts' | 'legacy' | 'calls';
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
  const [campaigns, setCampaigns] = useState<VoiceCampaignDto[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('');
  const [scriptPreviewLang, setScriptPreviewLang] = useState<'en' | 'ml' | 'hi' | 'fr'>('en');
  const [retryBusy, setRetryBusy] = useState(false);
  const [massCallDepId, setMassCallDepId] = useState<string>(DEMO_IDS.departures.alleppeyMorning);
  const [massCallReason, setMassCallReason] = useState('Unclear squall forecast & reduced visibility — unsafe to sail');
  const [massCallResult, setMassCallResult] = useState<VoiceCampaignDto | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [dList, aList, alList, bList, sinkList, lStatus, recData, repList, campList] = await Promise.all([
        api.listAdminWeatherDecisions(),
        api.listAdminAlerts(),
        api.listAuditLogs(),
        api.listBookings({ id: DEMO_IDS.users.adminPriya, email: 'admin@demo.test', fullName: 'Priya Varma', role: 'ADMIN' }),
        api.listSinkMessages(),
        api.getLegacyStatus(),
        api.getRecoveryMetrics().catch(() => null),
        api.listGuideReplacements(DEMO_IDS.departures.trivandrumMissingGuide).catch(() => []),
        api.listVoiceCampaigns().catch(() => []),
      ]);
      setDecisions(dList);
      setAlerts(aList);
      setAuditLogs(alList);
      setBookings(bList);
      setSinkMessages(sinkList);
      setLegacyStatus(lStatus);
      if (recData) setRecovery(recData);
      setReplacements(repList);
      setCampaigns(campList);
      if (campList[0] && !campList.some((c) => c.campaignId === selectedCampaignId)) {
        setSelectedCampaignId(campList[0].campaignId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin operations data');
    }
  }, [api, selectedCampaignId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshNonce]);

  useEffect(() => {
    return api.subscribeVoiceEvents(() => {
      void api.listVoiceCampaigns().then(setCampaigns).catch(() => undefined);
    });
  }, [api]);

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
      if (api.mode === 'real') await api.importLegacyCsv(csvText.trim(), '');
      else await api.importLegacyCsv(`admin_upload_${Date.now()}.csv`, csvText);
      setCsvText('');
      setBusyMsg(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setBusyMsg(null);
      setError(err instanceof Error ? err.message : 'CSV import failed');
    }
  };

  const launchWeatherMassCall = async (departureId: string, reason: string) => {
    setBusyMsg('Cancelling trip & launching multilingual weather cancellation mass call...');
    setError(null);
    try {
      const camp = await api.triggerWeatherCancellationCalls(
        departureId,
        reason.trim() || 'Unclear and unsafe weather conditions',
        true,
      );
      setMassCallResult(camp);
      setSelectedCampaignId(camp.campaignId);
      setBusyMsg(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setBusyMsg(null);
      setError(err instanceof Error ? err.message : 'Failed to trigger weather cancellation mass call');
    }
  };

  const renderWeatherMassCallCard = () => (
    <section
      data-testid="admin-weather-mass-call-panel"
      className="rounded-3xl border border-[var(--risk-border)] bg-[var(--risk-surface)] p-5 shadow-[var(--shadow-glass)] space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[var(--risk)] text-white flex items-center justify-center shrink-0">
            <Icon name="rain" className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--risk)]">
              Unclear Weather Emergency Action
            </p>
            <h3 className="font-display-italic text-base font-bold text-[var(--text-primary)]">
              Cancel Trip &amp; Mass Call Guests
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Cancels the departure idempotently and places localized voice calls to consented guests explaining the cancellation and 1-tap swap/refund options.
            </p>
          </div>
        </div>
        {massCallResult && (
          <StatusChip
            label={`Mass Call Sent (${massCallResult.totalTargeted} guests)`}
            tone="rose"
          />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <label className="lg:col-span-4 block text-xs font-semibold text-[var(--text-secondary)] space-y-1">
          <span>Target Departure</span>
          <select
            aria-label="Target departure for weather mass call"
            value={massCallDepId}
            onChange={(e) => setMassCallDepId(e.target.value)}
            className="w-full min-h-[44px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value={DEMO_IDS.departures.alleppeyMorning}>Alleppey Backwater Boat Tour</option>
            <option value={DEMO_IDS.departures.munnarSunrise}>Munnar Tea Ridge &amp; Shola Hike</option>
            <option value={DEMO_IDS.departures.trivandrumMissingGuide}>Trivandrum Heritage Fort &amp; Spice Walk</option>
          </select>
        </label>
        <label className="lg:col-span-5 block text-xs font-semibold text-[var(--text-secondary)] space-y-1">
          <span>Unclear Weather Reason (spoken in call &amp; notice)</span>
          <input
            aria-label="Unclear weather cancellation reason"
            value={massCallReason}
            onChange={(e) => setMassCallReason(e.target.value)}
            className="w-full min-h-[44px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
        </label>
        <div className="lg:col-span-3">
          <Button
            variant="danger"
            data-testid="admin-weather-mass-call-btn"
            onClick={() => void launchWeatherMassCall(massCallDepId, massCallReason)}
            className="w-full justify-center"
          >
            Cancel &amp; Mass Call Guests
          </Button>
        </div>
      </div>
    </section>
  );

  if (tab === 'weather') {
    const cancelledCount = decisions.filter((d) => d.executed_action === 'CANCELLED').length;
    const pendingCount = decisions.filter((d) => d.recommended_action !== 'PROCEED' && d.executed_action === 'NONE').length;

    return (
      <div className="space-y-6">
        <div className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[rgba(232,116,59,0.16)] border border-[var(--accent)]/40 text-[var(--accent-hover)] flex items-center justify-center">
              <Icon name="rain" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--accent-hover)]">Agentic Safety Operations</p>
              <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Weather AI &amp; Risk Engine</h2>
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

        {renderWeatherMassCallCard()}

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
                ? 'bg-[var(--go-surface)] border-[var(--go)] text-[var(--go)]'
                : 'bg-[var(--risk-surface)] border-[var(--risk)] text-[var(--risk)]'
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
              {api.mode === 'mock' && <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const tampered = await api.verifyDecisionChain(true);
                  setChainResult(tampered);
                }}
              >
                Test Tamper Alert
              </Button>}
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
          <div className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go-border)] px-4 py-2.5 text-xs font-bold text-[var(--go)]">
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
                dec.decisionAction ?? (dec.admin_override_action
                  ? 'OVERRIDDEN'
                  : dec.executed_action === 'CANCELLED'
                    ? 'EXECUTED'
                    : 'RECOMMENDED');

              return (
                <article key={dec.id} className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">{dec.tour_title}</h3>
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
                    <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3">
                      <p className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)]">Rain Rate</p>
                      <p className="text-base font-extrabold text-[var(--text-primary)] mt-0.5">{wx.rainMmPerHr ?? '—'} mm/h</p>
                    </div>
                    <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3">
                      <p className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)]">Wind Speed</p>
                      <p className="text-base font-extrabold text-[var(--text-primary)] mt-0.5">{wx.windSpeedKnots ?? '—'} kt</p>
                    </div>
                    <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3">
                      <p className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)]">Marine Swell</p>
                      <p className="text-base font-extrabold text-[var(--text-primary)] mt-0.5">
                        {wx.waveHeightMeters !== null && wx.waveHeightMeters !== undefined ? `${wx.waveHeightMeters} m` : 'N/A'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3">
                      <p className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)]">Visibility</p>
                      <p className="text-base font-extrabold text-[var(--text-primary)] mt-0.5">{wx.visibilityKm ?? '--'} km</p>
                    </div>
                    <div className="rounded-2xl bg-[var(--bg-base)] border border-[var(--border-strong)] text-[var(--text-primary)] p-3 col-span-2 sm:col-span-1">
                      <p className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)]">Risk Score</p>
                      <p className="text-base font-black mt-0.5">{riskScore} / 100</p>
                      <div className="w-full h-1.5 bg-[var(--bg-glass)] rounded-full mt-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${riskScore >= 75 ? 'bg-[var(--risk)]' : riskScore >= 40 ? 'bg-[var(--watch)]' : 'bg-[var(--go)]'}`}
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

                  <p className="text-sm text-[var(--text-secondary)] bg-[var(--bg-raised)] rounded-2xl p-4 border border-[var(--border-soft)] leading-relaxed">
                    <strong className="text-[var(--text-primary)]">Reasoning Log:</strong> {dec.rationale}
                  </p>

                  {/* Tool-call timeline (inputs and outputs) */}
                  <div className="rounded-2xl bg-[var(--bg-base)] border border-[var(--border-soft)] text-[var(--text-secondary)] p-4 space-y-2.5">
                    <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--go)]">
                      Tool-Call Timeline ({Array.isArray(dec.tool_calls) ? dec.tool_calls.length : 0})
                    </p>
                    <div className="space-y-2">
                      {(dec.tool_calls ?? []).map((tc: any, idx: number) => (
                        <div key={idx} className="break-all rounded-xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3 text-[11px] font-mono">
                          <p className="text-[var(--watch)] font-bold">{idx + 1}. {tc.tool}</p>
                          <p className="text-[var(--text-muted)] mt-0.5">in: {JSON.stringify(tc.input)}</p>
                          <p className="text-[var(--go)] mt-0.5">out: {JSON.stringify(tc.output)}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-soft)]">
                    <span className="text-xs text-[var(--text-muted)]">
                      Admin Override: <strong className="text-[var(--text-primary)]">{dec.admin_override_action ?? 'None'}</strong>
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
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void launchWeatherMassCall(
                            dec.departure_id,
                            dec.rationale ?? 'Unclear and unsafe weather forecast',
                          )
                        }
                      >
                        Cancel &amp; Mass Call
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
          <section className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">Missing-Guide &amp; Risk Alerts</h2>
              <StatusChip label={`${alerts.length} Alerts`} tone={alerts.length > 0 ? 'rose' : 'slate'} pulse={alerts.length > 0} />
            </div>
            {alerts.length === 0 ? (
              <EmptyState title="No active alerts" subtitle="Use Trigger Missing-Guide Alert in the Demo Control Panel." />
            ) : (
              <div className="space-y-3">
                {alerts.map((a) => (
                  <div key={a.id} data-testid="admin-alert-row" className="rounded-2xl border border-[var(--risk-border)] bg-[var(--risk-surface)] p-4 space-y-1.5">
                    <div className="flex justify-between items-center">
                      <StatusChip label={a.alert_type} tone="rose" />
                      <span className="text-xs font-mono text-[var(--risk)]">{new Date(a.created_at).toLocaleTimeString()}</span>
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
                  <h3 className="text-xs font-mono font-extrabold uppercase tracking-wider text-[var(--accent-hover)]">
                    Replacement Guide Recommendations (F7)
                  </h3>
                  <StatusChip label="Admin Approval Required" tone="amber" />
                </div>
                {replacements.map((rep) => (
                  <div
                    key={rep.recommendationId}
                    className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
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

          <section className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-4">
            <h2 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">Immutable Audit Log</h2>
            <div className="space-y-2.5 max-h-96 overflow-auto pr-1">
              {auditLogs.map((l) => (
                <div key={l.id} className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3.5 text-xs">
                  <div className="flex justify-between font-bold text-[var(--text-primary)]">
                    <span>{l.action} · {l.actor_role}</span>
                    <span className="font-mono text-[var(--text-muted)]">{new Date(l.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] font-mono text-[11px] mt-1">{l.target_type}: {l.target_id}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Bookings Table & Mock SMS/Email Sink */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-3">
            <h2 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">Bookings Ledger ({bookings.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Tour</th>
                    <th className="py-2 pr-3">Seats</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">{b.tourTitle ?? b.departureId.slice(0, 8)}</td>
                      <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{b.seats}</td>
                      <td className="py-2.5 pr-3 font-mono text-[var(--text-secondary)]">₹{b.totalInr}</td>
                      <td className="py-2.5">
                        <StatusChip label={b.status} tone={b.status === 'CONFIRMED' ? 'emerald' : b.status === 'CANCELLED' ? 'rose' : 'sky'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display-italic text-lg font-bold text-[var(--text-primary)]">Mock SMS / Email Sink</h2>
              <StatusChip label="Mock Sink" tone="amber" />
            </div>
            {sinkMessages.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No outbound mock messages in current mode.</p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-auto">
                {sinkMessages.map((m) => (
                  <div key={m.id} className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <StatusChip label={m.channel} tone="sky" />
                      <span className="text-[var(--text-muted)] font-mono">{new Date(m.sentAt).toLocaleTimeString()}</span>
                    </div>
                    <p className="font-bold text-[var(--text-primary)]">{m.subject} → {m.recipient}</p>
                    <p className="text-[var(--text-secondary)]">{m.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  if (tab === 'calls') {
    const activeCamp = campaigns.find((c) => c.campaignId === selectedCampaignId) ?? campaigns[0] ?? null;
    const answeredPct = activeCamp && activeCamp.totalTargeted > 0
      ? Math.round((activeCamp.answeredCount / activeCamp.totalTargeted) * 100)
      : 0;
    const doneCalls = activeCamp
      ? activeCamp.calls.filter((c) => !['QUEUED', 'RINGING'].includes(c.status)).length
      : 0;
    const progressPct = activeCamp && activeCamp.totalTargeted > 0
      ? Math.round((doneCalls / activeCamp.totalTargeted) * 100)
      : 0;

    const statusTone = (status: string): 'emerald' | 'amber' | 'rose' | 'sky' | 'slate' => {
      if (status === 'ANSWERED') return 'emerald';
      if (status === 'RINGING' || status === 'QUEUED') return 'sky';
      if (status === 'NO_ANSWER' || status === 'BUSY' || status === 'FAILED') return 'rose';
      return 'amber';
    };

    return (
      <div data-testid="f11-admin-calls-view" className="space-y-6">
        <div className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] text-[var(--watch)] flex items-center justify-center">
              <Icon name="bell" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--accent-hover)]">
                Automated Voice Campaigns (F11)
              </p>
              <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">
                Arrival &amp; Weather Cancellation Call Blast Console
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCamp?.campaignKind === 'WEATHER_CANCELLATION' && (
              <StatusChip label="WEATHER CANCELLATION MASS CALL" tone="rose" />
            )}
            <SimulationBadge
              mode={activeCamp?.mode === 'LIVE' ? 'GEMINI' : 'SIMULATION'}
              label={activeCamp?.mode === 'LIVE' ? 'LIVE VOICE PROVIDER' : 'MOCK · SIMULATION'}
            />
            {activeCamp && activeCamp.failedCount > 0 && (
              <Button
                size="sm"
                loading={retryBusy}
                onClick={async () => {
                  setRetryBusy(true);
                  try {
                    await api.retryFailedVoiceCalls(activeCamp.campaignId);
                    await loadAll();
                    onDataChanged();
                  } finally {
                    setRetryBusy(false);
                  }
                }}
              >
                Retry failed ({activeCamp.failedCount})
              </Button>
            )}
          </div>
        </div>

        {renderWeatherMassCallCard()}

        {!activeCamp ? (
          <EmptyState
            title="No voice campaigns triggered yet"
            subtitle="Use Cancel & Mass Call Guests above, or Trigger Arrival Calls in the Demo Control Panel."
          />
        ) : (
          <>
            {campaigns.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {campaigns.map((c) => (
                  <Button
                    key={c.campaignId}
                    size="sm"
                    variant={c.campaignId === activeCamp.campaignId ? 'primary' : 'outline'}
                    onClick={() => setSelectedCampaignId(c.campaignId)}
                  >
                    {c.campaignKind === 'WEATHER_CANCELLATION' ? 'Weather Cancel' : 'Arrival'} · {c.tourTitle}
                  </Button>
                ))}
              </div>
            )}

            {activeCamp.campaignKind === 'WEATHER_CANCELLATION' && activeCamp.cancellationReason && (
              <div className="rounded-2xl border border-[var(--risk-border)] bg-[var(--risk-surface)] px-4 py-3 text-xs text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-[var(--risk)]">Cancellation Notice Broadcast:</strong> {activeCamp.cancellationReason}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">Consent &amp; SMS/Push fallbacks enforced</span>
              </div>
            )}

            {/* Summary KPI tiles + progress */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <RecoveryStat label="Total Targeted" value={`${activeCamp.totalTargeted}`} caption={activeCamp.stopName} tone="primary" />
              <RecoveryStat label="Answered Rate" value={`${answeredPct}%`} caption={`${activeCamp.answeredCount} answered`} tone="go" />
              <RecoveryStat
                label={activeCamp.campaignKind === 'WEATHER_CANCELLATION' ? '1: Acknowledged' : '1: Coming'}
                value={`${activeCamp.comingCount}`}
                caption={activeCamp.campaignKind === 'WEATHER_CANCELLATION' ? 'Heard cancel notice' : 'Confirmed walking'}
                tone="go"
              />
              <RecoveryStat
                label={activeCamp.campaignKind === 'WEATHER_CANCELLATION' ? '2: Need Callback' : '2: Need Time'}
                value={`${activeCamp.needMoreTimeCount}`}
                caption={activeCamp.campaignKind === 'WEATHER_CANCELLATION' ? 'Support alerted' : 'Notified guide'}
                tone="accent"
              />
              <RecoveryStat label="Failed / Retries" value={`${activeCamp.failedCount}`} caption="Auto SMS/Push fallback" tone="primary" />
            </div>

            <div className="rounded-2xl ch-glass p-4 space-y-2">
              <div className="flex justify-between text-xs font-bold text-[var(--text-primary)]">
                <span>Campaign Dispatch Progress ({doneCalls}/{activeCamp.totalTargeted} resolved)</span>
                <span className="font-mono">{progressPct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[var(--bg-raised)] overflow-hidden">
                <div className="h-full rounded-full bg-[var(--accent)] ch-ease" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            {/* Multilingual Pre-Approved Voice Template Preview */}
            <section className="rounded-3xl ch-glass p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display-italic text-sm font-bold text-[var(--text-primary)]">
                    Localized Pre-Approved TTS Voice Script
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Variable-interpolated templates only (no free-form LLM voice output; quiet hours &amp; consent enforced).
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {(['en', 'ml', 'hi', 'fr'] as const).map((lng) => (
                    <Button
                      key={lng}
                      size="sm"
                      variant={scriptPreviewLang === lng ? 'primary' : 'outline'}
                      onClick={() => setScriptPreviewLang(lng)}
                    >
                      {lng.toUpperCase()}
                    </Button>
                  ))}
                </div>
              </div>
              <p className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3.5 text-xs text-[var(--text-primary)]">
                {activeCamp.scriptTemplates[scriptPreviewLang]}
              </p>
            </section>

            {/* Live Call Campaign Table (masked phones only) */}
            <section className="rounded-3xl ch-glass p-5 shadow-[var(--shadow-glass)] overflow-x-auto">
              <table data-testid="f11-campaign-table" className="w-full text-left text-xs min-w-[700px]">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3 font-bold">Guest</th>
                    <th className="py-2.5 pr-3 font-bold">Masked Number</th>
                    <th className="py-2.5 pr-3 font-bold">Lang</th>
                    <th className="py-2.5 pr-3 font-bold">Status</th>
                    <th className="py-2.5 pr-3 font-bold">Attempts</th>
                    <th className="py-2.5 pr-3 font-bold">DTMF Response</th>
                    <th className="py-2.5 font-bold">Fallback Channel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {activeCamp.calls.map((row) => (
                    <tr key={row.callId}>
                      <td className="py-3 pr-3 font-semibold text-[var(--text-primary)]">{row.guestName}</td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-muted)]">{row.maskedPhone}</td>
                      <td className="py-3 pr-3 uppercase font-bold text-[var(--text-primary)]">{row.language}</td>
                      <td className="py-3 pr-3">
                        <StatusChip label={row.status} tone={statusTone(row.status)} pulse={row.status === 'RINGING'} />
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-primary)]">{row.attempts}</td>
                      <td className="py-3 pr-3 font-bold text-[var(--text-primary)]">{row.response}</td>
                      <td className="py-3 font-mono text-[var(--text-muted)]">{row.fallbackChannel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && <ErrorState message={error} onRetry={() => void loadAll()} />}
      <section className="rounded-3xl ch-glass p-6 shadow-[var(--shadow-glass)] space-y-4">
        <div>
          <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--accent-hover)]">On-Premises Bridge</p>
          <h2 className="font-display-italic text-xl font-bold text-[var(--text-primary)]">Legacy Java Office · CSV Import &amp; Dead-Letter Log</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Deduplicates files by <code>SHA-256</code>, upserts valid bookings idempotently on <code>external_ref</code>, and routes rejected rows to <code>legacy_dead_letters</code>.
          </p>
        </div>

        {api.mode === 'real' ? (
          <label className="block text-xs font-semibold text-[var(--text-secondary)] space-y-1.5">
            <span>CSV file name in the drop folder</span>
            <input
              className="border border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--text-primary)] rounded-2xl w-full p-3 text-sm"
              value={csvText}
              onChange={(event) => setCsvText(event.target.value)}
              placeholder="sample_java_export.csv"
            />
          </label>
        ) : (
          <textarea
            aria-label="CSV batch input"
            rows={3}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Paste CSV batch (external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language)..."
            className="w-full rounded-2xl border border-[var(--border-strong)] p-3.5 text-xs font-mono bg-[var(--bg-raised)] text-[var(--text-primary)]"
          />
        )}
        <Button onClick={() => void uploadCsv()}>Import CSV Batch</Button>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-3xl ch-glass p-5 shadow-[var(--shadow-glass)] space-y-3">
          <h3 className="font-display-italic text-sm font-bold text-[var(--text-primary)]">Files Processed ({legacyStatus.files.length})</h3>
          {legacyStatus.files.map((f) => (
            <div key={f.id} className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3.5 text-xs space-y-1">
              <p className="font-bold text-[var(--text-primary)]">{f.filename}</p>
              <p className="font-mono text-[10px] text-[var(--text-muted)] truncate">sha256: {f.sha256}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <StatusChip label={`${f.rows_imported} Imported`} tone="emerald" />
                <StatusChip label={`${f.rows_failed} Rejected`} tone={f.rows_failed > 0 ? 'rose' : 'slate'} />
              </div>
            </div>
          ))}
        </section>

        <section className="rounded-3xl ch-glass p-5 shadow-[var(--shadow-glass)] space-y-3">
          <h3 className="font-display-italic text-sm font-bold text-[var(--text-primary)]">Dead-Letter Rows ({legacyStatus.files.reduce((total, file) => total + file.rows_failed, 0)})</h3>
          {legacyStatus.deadLetters.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">{api.mode === 'real' ? 'The booking office keeps row details. See rejected counts by file.' : 'Zero dead-letter errors.'}</p>
          ) : (
            legacyStatus.deadLetters.map((dl) => (
              <div key={dl.id} className="rounded-2xl bg-[var(--risk-surface)] border border-[var(--risk-border)] p-3.5 text-xs space-y-1">
                <p className="font-bold text-[var(--risk)]">{dl.filename} · Row {dl.row_number}</p>
                <p className="text-[var(--text-primary)]">{dl.error_reason}</p>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
};
