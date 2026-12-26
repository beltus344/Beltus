'use client';

import { useRefreshState } from './PortalRefresh';
import { PortalLoadError } from './PortalAlert';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api/client';

const countFormat = new Intl.NumberFormat('en-IN');
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const sources = { direct: 'Direct or no referrer', search: 'Search', social: 'Social media', referral: 'Other referrals', internal: 'Internal navigation' };
const decisions = { accepted: 'Accept All', customized: 'Customized', rejected: 'Reject Optional', withdrawn: 'Withdrawn' };

function shortVisitorId(id) {
  return id.length > 20 ? `${id.slice(0, 12)}…${id.slice(-4)}` : id;
}

function countryName(code) {
  return code && /^[A-Z]{2}$/.test(code) ? regionNames.of(code) || 'Unavailable' : 'Unavailable';
}

function duration(milliseconds) {
  const seconds = Math.round(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && `${hours}h`, (minutes || hours) && `${minutes}m`, `${seconds % 60}s`].filter(Boolean).join(' ');
}

function Breakdown({ title, rows, label = (value) => value }) {
  return (
    <section className="crm-panel">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows?.length ? (
        <dl className="mt-2 divide-y divide-ink-900/10 text-sm">
          {rows.map(({ _id, count }) => <div className="flex justify-between gap-3 py-2" key={_id}>
            <dt className="min-w-0 [overflow-wrap:anywhere]">{label(_id)}</dt><dd className="tabular-nums">{countFormat.format(count)}</dd>
          </div>)}
        </dl>
      ) : <p className="mt-2 text-sm text-mist-500">No data in this range.</p>}
    </section>
  );
}

export default function VisitorSessionsReport({ query }) {
  const [page, setPage] = useRefreshState('analytics.page', 1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const active = result?.page === page && result.attempt === attempt ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (document.hidden || pending || controller.signal.aborted) return;
      pending = true;
      try {
        const data = await apiRequest(`/website/report/visitors?${query}&page=${page}`, { cache: 'no-store', signal: controller.signal });
        if (!data?.summary || !data.breakdowns || !Array.isArray(data.rows) || !Array.isArray(data.choices)) throw new Error('Invalid visitor report');
        if (!controller.signal.aborted) {
          const availablePages = Math.max(1, Math.ceil(data.summary.sessions / data.pageSize));
          if (page > availablePages) setPage(availablePages);
          else setResult({ page, attempt, data });
        }
      } catch (error) {
        if (!controller.signal.aborted) setResult({ page, attempt, requestId: error.requestId, error: error.status === 403
          ? 'Your account does not have permission to view visitor sessions.' : 'Visitor sessions could not be loaded.' });
      } finally {
        pending = false;
      }
    }
    void load();
    const interval = window.setInterval(load, 30_000);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', load);
    };
  }, [query, page, attempt, setPage]);

  if (!active) return <p className="crm-panel text-sm" role="status">Loading visitor sessions…</p>;
  if (active.error) return <PortalLoadError title="Visitor sessions unavailable"
    message={active.error + (active.requestId ? ` Reference: ${active.requestId}` : '')}
    onRetry={() => setAttempt(attempt + 1)} />;

  const { summary, breakdowns, rows, pageSize } = active.data;
  const lastPage = Math.max(1, Math.ceil(summary.sessions / pageSize));
  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="visitor-sessions-heading">
      <div className="crm-panel">
        <h2 id="visitor-sessions-heading" className="text-base font-semibold">Visitor Analytics</h2>
        <p className="mt-2 text-sm text-mist-500">Counts cover browsers that opted in through Accept All Cookies or Customize Preferences. Activity is grouped by session start (UTC). A returning visitor had a later session in the selected range.</p>
        <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
          {[
            ['Total visits (sessions)', summary.sessions], ['Unique visitors', summary.uniqueVisitors],
            ['New visitors', summary.newVisitors], ['Returning visitors', summary.returningVisitors],
            ['Total visitor page views', summary.pageViews], ['Average session duration', summary.sessions ? duration(summary.averageDurationMs) : '—'],
          ].map(([label, value]) => <div className="rounded-lg bg-mist-50 p-3" key={label}>
            <dt className="text-xs font-semibold text-mist-500">{label}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums">{typeof value === 'number' ? countFormat.format(value) : value}</dd>
          </div>)}
        </dl>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-4">
        <Breakdown title="Devices" rows={breakdowns.device} />
        <Breakdown title="Browsers" rows={breakdowns.browser} />
        <Breakdown title="Operating systems" rows={breakdowns.os} />
        <Breakdown title="Countries" rows={breakdowns.country} label={countryName} />
        <Breakdown title="Most visited pages" rows={breakdowns.pages} />
        <Breakdown title="Traffic sources" rows={breakdowns.source} label={(value) => sources[value] || 'Unknown'} />
      </div>

      <section className="crm-panel min-w-0">
        <h3 className="text-base font-semibold">Visitor sessions</h3>
        {rows.length ? (
          <div className="mt-3 overflow-x-auto" role="region" tabIndex={0} aria-label="Visitor sessions table">
            <table className="w-full min-w-[73rem] text-left text-sm">
              <thead><tr>{['Visitor ID', 'Session timing (UTC)', 'Country', 'Device', 'Browser', 'OS', 'Landing page', 'Visited pages', 'Referrer', 'Estimated duration', 'Cookie decision', 'Analytics consent'].map((label) => (
                <th className="border-b border-ink-900/10 px-2 py-2" scope="col" key={label}>{label}</th>
              ))}</tr></thead>
              <tbody>{rows.map((row) => <tr className="border-b border-ink-900/10 align-top" key={row._id}>
                <th className="max-w-36 break-all px-2 py-3 font-medium" scope="row" title={row.visitorId}>{shortVisitorId(row.visitorId)}<span className="block text-xs text-mist-500">{row.returning ? 'Returning' : 'New'}</span></th>
                <td className="min-w-44 px-2 py-3">{dateFormat.format(new Date(row.startedAt))}
                  {row.lastActivityAt && <span className="block text-xs text-mist-500">Last activity {dateFormat.format(new Date(row.lastActivityAt))}</span>}
                  {row.firstVisitAt && <span className="block text-xs text-mist-500">First visit {dateFormat.format(new Date(row.firstVisitAt))}</span>}
                </td>
                <td className="px-2 py-3">{countryName(row.country)}</td><td className="px-2 py-3">{row.device}</td>
                <td className="px-2 py-3">{row.browser}</td><td className="px-2 py-3">{row.os}</td>
                <td className="max-w-44 px-2 py-3 [overflow-wrap:anywhere]">{row.entryPage || row.pages[0]?.page || 'Unavailable'}</td>
                <td className="max-w-52 px-2 py-3 [overflow-wrap:anywhere]">{row.pages.length ? row.pages.map(({ page, count }) => <span className="block" key={page}>{page} ({countFormat.format(count)})</span>) : `Activity on ${row.entryPage || 'a public page'}`}</td>
                <td className="px-2 py-3">{sources[row.source] || 'Unknown'}</td><td className="px-2 py-3">{duration(row.durationMs)}</td>
                <td className="px-2 py-3">{decisions[row.cookieDecision] || 'Unavailable'}<span className="block text-xs text-mist-500">{row.visitorPolicyVersion}</span></td>
                <td className="px-2 py-3">Visitor Analytics: Yes<span className="block text-xs text-mist-500">Aggregate: {row.aggregateAnalytics ? 'Yes' : 'No'}</span></td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : <p className="mt-3 text-sm text-mist-500">No visitor sessions are available for this page and date range.</p>}
        {(page > 1 || lastPage > 1) && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="crm-secondary-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm">Page {page} of {lastPage}</span>
          <button type="button" className="crm-secondary-button" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </section>
    </section>
  );
}
