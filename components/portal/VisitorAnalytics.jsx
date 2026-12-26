'use client';

import { useRefreshState } from './PortalRefresh';
import { PortalLoadError } from './PortalAlert';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import VisitorSessionsReport from '@/components/portal/VisitorSessionsReport';

const metricLabels = {
  server_request: 'Server page requests',
  consented_view: 'Opt-in page views',
};
const sources = { direct: 'Direct or no referrer', search: 'Search', social: 'Social media', referral: 'Other referrals', internal: 'Internal navigation' };
const dateLabel = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const number = new Intl.NumberFormat('en-IN');
const selectClass = 'min-h-10 rounded-lg border border-ink-900/10 bg-white px-2 text-sm text-ink-900';
const dayLength = 86_400_000;

function percentage(count, total) {
  return total ? `${(count / total * 100).toFixed(1)}%` : '—';
}

function reportError(error) {
  if (error.status === 403) return 'Your account does not have permission to view visitor analytics.';
  if (error.status === 401) return 'Your session has expired. Sign in to view visitor analytics.';
  if (error.status === 422) return 'The analytics API rejected this date range.';
  if (error.status === 429) return 'Too many report requests. Wait a moment and try again.';
  return 'Visitor analytics could not be loaded. Try again shortly.';
}

function groupTraffic(rows, kind, start, end, interval) {
  const byDay = new Map(rows.filter((row) => row._id.kind === kind).map((row) => [row._id.day, row.count]));
  const groups = new Map();
  const endDay = new Date(end);
  for (const day = new Date(start); day <= endDay; day.setUTCDate(day.getUTCDate() + 1)) {
    const bucket = new Date(day);
    if (interval === 'week') bucket.setUTCDate(bucket.getUTCDate() - (bucket.getUTCDay() + 6) % 7);
    if (interval === 'month') bucket.setUTCDate(1);
    const key = bucket.toISOString();
    groups.set(key, (groups.get(key) || 0) + (byDay.get(day.toISOString()) || 0));
  }
  return [...groups].map(([day, count]) => ({ day, count }));
}

export default function VisitorAnalytics() {
  const [period, setPeriod] = useRefreshState('analytics.period', '30');
  const utcToday = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useRefreshState('analytics.from', utcToday);
  const [to, setTo] = useRefreshState('analytics.to', utcToday);
  const [kind, setKind] = useRefreshState('analytics.kind', 'consented_view');
  const [interval, setInterval] = useRefreshState('analytics.interval', 'day');
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [reportType, setReportType] = useRefreshState('analytics.reportType', 'aggregate');
  const custom = period === 'custom';
  const invalidRange = custom && (!from || !to || from > to || to > utcToday || Date.parse(to) - Date.parse(from) >= 90 * dayLength);
  const query = invalidRange ? '' : new URLSearchParams(custom ? { from, to } : { days: period }).toString();
  const report = result?.query === query ? result.report : null;
  const error = result?.query === query ? result.error : '';

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    let pending = false;
    let forbidden = false;
    async function load() {
      if (pending || forbidden || document.hidden) return;
      pending = true;
      try {
        const report = await apiRequest(`/website/report?${query}`, { cache: 'no-store', signal: controller.signal });
        const end = report?.to ?? (custom ? null : report?.today);
        if (!report?.from || !end || !report.today || !Array.isArray(report.consent) ||
          !['timeseries', 'pages', 'sources'].every((key) => Array.isArray(report.traffic?.[key]))) {
          throw new Error('Invalid analytics report');
        }
        if (!controller.signal.aborted) setResult({ query, report: { ...report, to: end } });
      } catch (error) {
        forbidden = error.status === 401 || error.status === 403;
        if (!controller.signal.aborted) setResult({ query, error: reportError(error), requestId: error.requestId });
      } finally {
        pending = false;
      }
    }
    void load();
    const refresh = window.setInterval(load, 30_000);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      window.clearInterval(refresh);
      document.removeEventListener('visibilitychange', load);
    };
  }, [query, custom, attempt]);

  function refreshReport() {
    setResult(null);
    setAttempt((value) => value + 1);
  }

  const traffic = report?.traffic;
  const countsFor = (metric) => (traffic?.timeseries || []).filter(({ _id }) => _id.kind === metric);
  const totalOf = (rows) => rows.reduce((n, row) => n + row.count, 0);
  const views = countsFor('consented_view');
  const totalViews = totalOf(views);
  const consentRows = report?.consent || [];
  const choiceCount = (action) => consentRows.find(({ _id }) => _id === action)?.count || 0;
  const totalConsent = totalOf(consentRows);
  const accepted = choiceCount('accepted');
  const rejected = choiceCount('rejected');
  const customized = choiceCount('customized');
  const withdrawn = choiceCount('withdrawn');
  const acceptedWithVisitors = consentRows.find(({ _id }) => _id === 'accepted')?.visitorAnalytics;
  const visitorChoiceCount = (action) => report?.visitorChoices?.find(({ _id }) => _id === action)?.count || 0;
  const acceptAllRate = percentage(accepted, accepted + rejected + customized);
  const rate = (key) => percentage(consentRows.reduce((n, row) => n + row[key], 0), totalConsent);
  const pages = (traffic?.pages || []).filter(({ _id }) => _id.kind === kind);
  const sourceRows = (traffic?.sources || []).filter(({ _id }) => _id.kind === kind);
  const total = totalOf(countsFor(kind));
  const buckets = report ? groupTraffic(traffic.timeseries, kind, report.from, report.to, interval) : [];
  const peak = Math.max(1, ...buckets.map(({ count }) => count));

  return (
    <>
      <div className="crm-page-heading">
        <div><h1>Visitor &amp; Cookie Analytics</h1><p>Aggregated public page views and cookie choices for the selected dates.</p></div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm text-ink-900">Date range (UTC)
            <select className={selectClass} value={period} onChange={(event) => setPeriod(event.target.value)}>
              <option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="custom">Custom dates</option>
            </select>
          </label>
          {custom && (
            <>
              <label className="grid gap-1 text-sm text-ink-900">From (UTC)
                <input type="date" className={selectClass} value={from} max={utcToday} onChange={(event) => setFrom(event.target.value)} />
              </label>
              <label className="grid gap-1 text-sm text-ink-900">To (UTC)
                <input type="date" className={selectClass} value={to} max={utcToday} onChange={(event) => setTo(event.target.value)} />
              </label>
            </>
          )}
          {report && <button type="button" className="crm-secondary-button" onClick={refreshReport}>Refresh report</button>}
        </div>
      </div>
      {invalidRange ? <p className="crm-panel text-sm" role="status">Choose up to 90 calendar days ending on or before today (UTC).</p> : error ? (
        <PortalLoadError title="Visitor analytics unavailable" message={error + (result.requestId ? ` Reference: ${result.requestId}` : '')}
          onRetry={refreshReport} />
      ) : !report ? <p role="status" className="crm-panel text-sm">Loading visitor analytics…</p> : (
        <div className="grid gap-4">
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
            {[
              ['Total opt-in page views', totalViews],
              ...(report.to === report.today && report.from !== report.today ? [['Opt-in page views today', totalOf(views.filter(({ _id }) => _id.day === report.today))]] : []),
              ['Server page requests', totalOf(countsFor('server_request'))],
              ['Accept All choices', accepted],
              ['Rejected optional cookies', rejected],
              ['Accept all rate', acceptAllRate],
            ].map(([label, value]) => (
              <div className="crm-panel" key={label}><dt className="text-xs font-semibold text-mist-500">{label}</dt><dd className="mt-2 text-xl font-bold tabular-nums">{typeof value === 'number' ? number.format(value) : value}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Analytics report type">
            {[['aggregate', 'Aggregate traffic'], ['visitors', 'Detailed visitor analytics']].map(([key, label]) => (
              <button className={reportType === key ? 'crm-primary-button' : 'crm-secondary-button'} type="button" key={key}
                aria-pressed={reportType === key} onClick={() => setReportType(key)}>{label}</button>
            ))}
          </div>
          {reportType === 'visitors' ? <VisitorSessionsReport key={`${query}-${attempt}`} query={query} /> : <>
          <section className="crm-panel">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Traffic overview</h2>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Traffic metric" className={selectClass} value={kind} onChange={(event) => setKind(event.target.value)}>
                  {Object.entries(metricLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <select aria-label="Chart interval" className={selectClass} value={interval} onChange={(event) => setInterval(event.target.value)}>
                  <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
                </select>
              </div>
            </div>
            {!report.aggregateEnabled && <p className="mt-2 text-sm text-mist-500">New server request counting is disabled.</p>}
            {total ? (
              <>
                <div role="img" aria-label={`${number.format(total)} ${metricLabels[kind].toLowerCase()} across the selected range in UTC`} className="mt-5 flex h-32 items-end gap-px border-b border-ink-900/10 sm:gap-1">
                  {buckets.map(({ day, count }) => (
                    <div key={day} className="min-w-0 flex-1 rounded-t-sm bg-electric-500" style={{ height: count / peak * 100 + '%' }} title={`${dateLabel.format(new Date(day))} · ${number.format(count)}`} />
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-xs text-mist-500"><span>{dateLabel.format(new Date(report.from))}</span><span>{dateLabel.format(new Date(report.to))} UTC</span></div>
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer font-semibold">View traffic counts</summary>
                  <dl className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
                    {buckets.map(({ day, count }) => <div key={day} className="rounded-lg bg-mist-50 p-2"><dt>{dateLabel.format(new Date(day))}</dt><dd className="font-semibold">{number.format(count)}</dd></div>)}
                  </dl>
                </details>
              </>
            ) : <p className="mt-4 text-sm text-mist-500">No {metricLabels[kind].toLowerCase()} recorded for this period.</p>}
          </section>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="crm-panel">
              <h2 className="text-base font-semibold">Popular pages</h2>
              {pages.length ? (
                <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Popular pages table">
                  <table className="w-full text-left text-sm">
                    <thead><tr><th className="pb-2 pr-2" scope="col">Page</th><th className="pb-2 pr-2 text-right" scope="col">Count</th><th className="pb-2 text-right" scope="col">Share</th></tr></thead>
                    <tbody>{pages.map(({ _id, count }) => <tr key={_id.page} className="border-t border-ink-900/10"><th scope="row" className="py-2 pr-2 font-medium [overflow-wrap:anywhere]">{_id.page}</th><td className="pr-2 text-right tabular-nums">{number.format(count)}</td><td className="text-right tabular-nums">{total ? `${(count / total * 100).toFixed(1)}%` : '—'}</td></tr>)}</tbody>
                  </table>
                </div>
              ) : <p className="mt-3 text-sm text-mist-500">No page data for this period.</p>}
            </section>
            <section className="crm-panel">
              <h2 className="text-base font-semibold">Traffic sources</h2>
              {sourceRows.length ? <dl className="mt-3 divide-y divide-ink-900/10 text-sm">
                {sourceRows.map(({ _id, count }) => <div key={_id.source} className="flex justify-between gap-3 py-2"><dt>{sources[_id.source]}</dt><dd>{number.format(count)}</dd></div>)}
              </dl> : <p className="mt-3 text-sm text-mist-500">No source data for this period.</p>}
            </section>
          </div>
          </>}
          <section className="crm-panel">
            <h2 className="text-base font-semibold">Cookie consent breakdown</h2>
            {totalConsent ? (
              <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3 text-sm">
                {[
                  ['Recorded consent choices', totalConsent],
                  ['Accept All including Visitor Analytics', acceptedWithVisitors ?? (accepted ? '—' : 0)],
                  ['Customized preferences', customized],
                  ['Withdrew optional consent', withdrawn],
                ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd className="font-semibold">{typeof count === 'number' ? number.format(count) : count}</dd></div>)}
                {['analytics', 'performance', 'marketing'].map((key) => <div key={key}><dt className="capitalize">{key} consent</dt><dd className="font-semibold">{rate(key)}</dd></div>)}
              </dl>
            ) : <p className="mt-3 text-sm text-mist-500">No consent choices recorded for this period and policy version.</p>}
            {Array.isArray(report.visitorChoices) && <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3 border-t border-ink-900/10 pt-3 text-sm">
              {[['granted', 'Visitor Analytics opted in'], ['declined', 'Visitor Analytics declined'], ['withdrawn', 'Visitor Analytics withdrawn']].map(([action, label]) => (
                <div key={action}><dt>{label}</dt><dd className="font-semibold">{number.format(visitorChoiceCount(action))}</dd></div>
              ))}
            </dl>}
            <p className="mt-3 text-xs text-mist-500">The Accept All rate uses Accept All, Reject Optional, and Customize choices as its denominator. Category rates also include withdrawals. Older Accept All choices covered standard cookies only.</p>
          </section>
        </div>
      )}
    </>
  );
}
