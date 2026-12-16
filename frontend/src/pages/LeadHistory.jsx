import { useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import axios from 'axios';
import { Search } from 'lucide-react';
import Layout from '../components/Layout';
import SalesDateRange from '../components/SalesDateRange';
import { useAuth } from '../context/AuthContext';
import { getWorkspaceBrand } from '../utils/workspaceBrand';
import { indiaDay, indiaTime } from '../utils/salesDates';
import API_BASE_URL from '../api';
import './LeadHistory.css';

const api = API_BASE_URL + '/api/leads/history';
const dayMs = 86400000;
const stages = ['Added', 'Called', 'Callback', 'Not attend', 'Qualified', 'Appointment', 'Converted', 'Rejected'];
const transitions = ['Added → first call', 'Called → qualified', 'Qualified → appointment', 'Added → converted'];
const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'long', ...indiaTime });
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', ...indiaTime });
const dayNumber = new Intl.DateTimeFormat('en-IN', { day: 'numeric', ...indiaTime });
const fullDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...indiaTime });
const time = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, ...indiaTime });
const omitted = new Set(['_id', '__v', 'tenantId', 'pipelineHistory', 'historyEvents', 'callHistory', 'assignedSalesperson',
    'assignedEmployee', 'legacyAssignedEmployee', 'currentLeadId', 'customer', 'paymentScreenshot']);
const label = field => field.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase());

function monthRange(day, offset = 0) {
    const date = new Date(day + 'T00:00:00Z');
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + offset);
    const from = date.toISOString().slice(0, 10);
    date.setUTCMonth(date.getUTCMonth() + 1);
    date.setUTCDate(0);
    return { from, to: date.toISOString().slice(0, 10) };
}

function duration(ms) {
    if (ms == null) return '—';
    const minutes = Math.floor(ms / 60000);
    if (minutes >= 1440) return Math.floor(minutes / 1440) + 'd ' + Math.floor(minutes / 60) % 24 + 'h';
    if (minutes >= 60) return Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm';
    return minutes + 'm';
}

function LeadsChart({ addedDays, range, isMonth }) {
    const start = Date.parse(range.from);
    const length = (Date.parse(range.to) - start) / dayMs + 1;
    const binSize = Math.ceil(length / 31);
    const bars = Array.from({ length: Math.ceil(length / binSize) }, (_, index) => ({
        date: start + index * binSize * dayMs, count: 0
    }));
    Object.entries(addedDays).forEach(([day, count]) => {
        const bar = bars[Math.floor((Date.parse(day) - start) / dayMs / binSize)];
        if (bar) bar.count += count;
    });
    const max = Math.max(1, ...bars.map(bar => bar.count));
    const last = Date.parse(range.to);
    return <section className="history-chart" aria-label="Leads added per day">
        <header><h2>Leads added {binSize === 1 ? 'per day' : 'over time'}</h2>
            <span>{shortDate.format(start)} – {shortDate.format(last)}</span></header>
        <div className="history-bars" role="list">{bars.map(({ date, count }) => {
            const through = Math.min(last, date + (binSize - 1) * dayMs);
            const caption = shortDate.format(date) + (date === through ? '' : ' – ' + shortDate.format(through));
            const title = caption + ' · ' + count + (count === 1 ? ' lead' : ' leads');
            return <div key={date} role="listitem" aria-label={title} title={title}
                className={count === 0 ? 'empty' : count === max ? 'peak' : ''}
                style={{ height: count ? (count / max * 100) + '%' : '3px' }} />;
        })}</div>
        <div className="history-axis">{[...new Set([0, .25, .5, .75, 1]
            .map(part => start + Math.round((length - 1) * part) * dayMs))]
            .map(date => <span key={date}>{(isMonth ? dayNumber : shortDate).format(date)}</span>)}</div>
    </section>;
}

function CallbackDate({ value, callbacks = [] }) {
    const popup = useRef(null);
    const popupId = useId();

    function open(trigger) {
        const panel = popup.current;
        if (panel.matches(':popover-open')) return;
        const bounds = trigger.getBoundingClientRect();
        panel.showPopover();
        const left = Math.max(8, Math.min(bounds.left, window.innerWidth - panel.offsetWidth - 8));
        const top = bounds.bottom + panel.offsetHeight <= window.innerHeight - 8
            ? bounds.bottom : Math.max(8, bounds.top - panel.offsetHeight);
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
    }

    if (!callbacks.length) return <StageDate value={value} />;
    return <div onPointerLeave={event => {
        if (event.pointerType === 'mouse') popup.current.hidePopover();
    }}
        onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) popup.current.hidePopover();
        }}>
        <button type="button" className="history-callback-trigger" popoverTarget={popupId}
            onPointerEnter={event => {
                if (event.pointerType === 'mouse') open(event.currentTarget);
            }}
            onClick={event => {
                event.preventDefault();
                open(event.currentTarget);
            }}>
            <StageDate value={value} />
            <small>{callbacks.length} {callbacks.length === 1 ? 'callback' : 'callbacks'}</small>
        </button>
        <div id={popupId} ref={popup} popover="auto" className="history-callback-popup">
            <ul aria-label="Recorded callbacks">
                {callbacks.map(({ status, at }, index) => {
                    const date = new Date(at);
                    return <li key={index}>
                        <strong>{status}</strong>
                        <time dateTime={date.toISOString()}>
                            {fullDate.format(date)} · {time.format(date).toUpperCase()}
                        </time>
                    </li>;
                })}
            </ul>
        </div>
    </div>;
}

function StageDate({ value, rejected }) {
    if (!value) return <span className="history-dash">—</span>;
    const date = new Date(value);
    return <time dateTime={date.toISOString()}>{rejected && 'Rejected '}{shortDate.format(date)}
        <small>{time.format(date).toUpperCase()}</small></time>;
}

function LeadTimeline({ lead, row, kind }) {
    const [openedAt] = useState(Date.now);
    const events = lead.historyEvents;
    const changes = events.filter(event => event.field !== 'created');
    const closed = events.findLast(event => event.stage === 'Converted' || event.stage === 'Rejected');
    const elapsed = (closed ? Date.parse(closed.at) : openedAt) - Date.parse(lead.createdAt);
    const pipeline = new URLSearchParams({ lead: lead._id });
    if (['Meta Leads', 'Cold Leads', 'Growth Leads'].includes(row.channel)) {
        pipeline.set('channel', row.channel);
        pipeline.set('service', 'All');
    }

    return <>
        <p className="history-eyebrow">Pipeline timeline{row.code && ' · ' + row.code}</p>
        <h2>{row.name}</h2>
        <p className="history-muted">{[row.company, row.channel, row.service, row.archived && 'Archived'].filter(Boolean).join(' · ')}</p>
        <div className="history-timeline-metrics">
            <div><small>Total time in pipeline</small><strong>{elapsed >= 0 ? duration(elapsed) : '—'}</strong></div>
            <div><small>Stage changes</small><strong>{changes.length}</strong></div>
        </div>
        <ol className="history-timeline">{events.map((event, index) => {
            const previous = events[index - 1];
            const from = event.from === 'Lead' || event.from === 'New' ? 'Added' : event.from;
            const date = new Date(event.at);
            const callback = event.stage === 'Callback' && event.to?.match(/\((\d+)\)/)?.[1];
            const note = callback && lead['callback' + callback + 'Description'];
            return <li key={index} data-stage={event.stage}>
                <div><strong>{event.field === 'created' ? 'Lead created' : [from, event.to || 'Cleared'].filter(Boolean).join(' → ')}</strong>
                    <small>{previous ? '+' + duration(date - new Date(previous.at)) : 'start'}</small></div>
                <time dateTime={date.toISOString()}>{fullDate.format(date)} · {time.format(date).toUpperCase()}</time>
                {note && <p className="history-muted">{note}</p>}
            </li>;
        })}</ol>
        {kind === 'leads' && <Link className="sales-primary history-open" to={'/sales?' + pipeline}>Open lead in pipeline</Link>}
        <details className="history-lead-details">
            <summary>Lead details</summary>
            <dl>{Object.entries(lead)
                .filter(([key, value]) => !omitted.has(key) && value != null && value !== '')
                .flatMap(([key, value]) => typeof value === 'object' && !Array.isArray(value)
                    ? Object.entries(value).filter(([, item]) => item != null && item !== '').map(([field, item]) => [key + ' ' + field, item])
                    : [[key, value]])
                .filter(([, value]) => typeof value !== 'object')
                .map(([key, value]) => <div key={key}><dt>{label(key)}</dt><dd>{key.endsWith('At') && Number.isFinite(Date.parse(value))
                    ? fullDate.format(new Date(value)) + ' · ' + time.format(new Date(value)) : String(value)}</dd></div>)}</dl>
        </details>
    </>;
}

export default function LeadHistory() {
    const { user } = useAuth();
    const brand = getWorkspaceBrand(user);
    const allowed = user?.role === 'Admin' && ['skite', 'robotriq'].includes(brand);
    const [range, setRange] = useState(() => monthRange(indiaDay(new Date())));
    const [kind, setKind] = useState('leads');
    const [channel, setChannel] = useState('');
    const [service, setService] = useState('');
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [selected, setSelected] = useState('');
    const [lead, setLead] = useState(null);
    const [error, setError] = useState('');
    const [detailError, setDetailError] = useState('');
    const [exportError, setExportError] = useState('');
    const [exporting, setExporting] = useState(false);
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        if (!allowed) return;
        const controller = new AbortController();
        setData(null);
        setError('');
        setExportError('');
        axios.get(api, { params: { ...range, kind, channel, service, page, q: search }, signal: controller.signal })
            .then(({ data: result }) => {
                if (controller.signal.aborted) return;
                setData(result);
                setSelected(current => result.leads.some(row => row._id === current) ? current : result.leads[0]?._id || '');
            })
            .catch(error => { if (!controller.signal.aborted) setError(error.response?.data?.message || 'Could not load lead history.'); });
        return () => controller.abort();
    }, [allowed, range, kind, channel, service, page, search, refresh]);

    useEffect(() => {
        setLead(null);
        setDetailError('');
        if (!allowed || !selected) return;
        const controller = new AbortController();
        axios.get(api + '/' + selected, { params: { kind }, signal: controller.signal })
            .then(({ data: result }) => { if (!controller.signal.aborted) setLead(result); })
            .catch(error => { if (!controller.signal.aborted) setDetailError(error.response?.data?.message || 'Could not load this lead.'); });
        return () => controller.abort();
    }, [allowed, selected, kind, refresh]);

    async function exportCsv() {
        setExporting(true);
        setExportError('');
        try {
            const response = await axios.get(api, { params: { ...range, kind, channel, service, q: search, format: 'csv' }, responseType: 'blob' });
            const url = URL.createObjectURL(response.data);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'lead-history-' + range.from + '-' + range.to + '.csv';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            setExportError('Could not export lead history.');
        } finally {
            setExporting(false);
        }
    }

    if (!allowed) return <Navigate to="/dashboard" replace />;
    const row = data?.leads.find(item => item._id === selected);
    const month = monthRange(range.from);
    const isMonth = month.from === range.from && month.to === range.to;
    const start = new Date(range.from + 'T00:00:00Z');
    const updateRange = next => { setPage(1); setRange(next); };
    const options = (current, values) => [...new Set([...(values || []), current])].filter(Boolean);

    return <Layout workspace compactTools salesWide>
        <section className="lead-history">
            <p className="history-eyebrow">Admin · Lead history · All times IST</p>
            <header className="history-heading">
                <div className="history-month">
                    <button aria-label="Previous month" onClick={() => updateRange(monthRange(range.from, -1))}>←</button>
                    <h1>{isMonth ? monthFormat.format(start) : shortDate.format(start) + ' – ' + shortDate.format(new Date(range.to + 'T00:00:00Z'))}
                        {isMonth && <> <span>{start.getUTCFullYear()}</span></>}</h1>
                    <button aria-label="Next month" onClick={() => updateRange(monthRange(range.from, 1))}>→</button>
                </div>
                <div className="history-filters">
                    <select aria-label="Lead type" value={kind} onChange={event => {
                        setSelected(''); setKind(event.target.value); setChannel(''); setService(''); setPage(1);
                    }}>
                        <option value="leads">Sales &amp; leads</option>
                        {brand === 'robotriq' && <><option value="training">Training leads</option><option value="sales">Sales enquiries</option>
                            <option value="enquiries">Direct enquiries</option></>}
                    </select>
                    <select aria-label="Channel" value={channel} onChange={event => { setChannel(event.target.value); setPage(1); }}>
                        <option value="">All channels</option>
                        {options(channel, data?.channels).map(value => <option key={value}>{value}</option>)}
                    </select>
                    <select aria-label="Service" value={service} onChange={event => { setService(event.target.value); setPage(1); }}>
                        <option value="">All services</option>
                        {options(service, data?.services).map(value => <option key={value}>{value}</option>)}
                    </select>
                    <button type="button" className="sales-primary" onClick={exportCsv} disabled={exporting || !data?.total}>
                        {exporting ? 'Exporting…' : 'Export CSV'}</button>
                </div>
            </header>
            <SalesDateRange key={range.from + range.to} range={range} onApply={updateRange} />
            {exportError && <p role="alert">{exportError}</p>}
            {error && <p role="alert">{error} <button onClick={() => setRefresh(value => value + 1)}>Retry</button></p>}
            {!data && !error && <p role="status" className="history-status">Loading lead history…</p>}
            {data && <>
                <div className="history-stages">{stages.map(stage => <div key={stage}>
                    <p>{stage}<i className="history-dot" data-stage={stage} /></p>
                    <strong>{data.counts[stage]}</strong><small>{stage === 'Added' ? 'new in range' : 'reached in range'}</small>
                </div>)}</div>
                <div className="history-insights">
                    <section className="history-averages" aria-label="Average time between stages">{transitions.map((transition, index) => <div key={transition}>
                        <p>{transition}</p><strong>{duration(data.averages[index])}</strong><small>avg in range</small>
                    </div>)}</section>
                    <LeadsChart addedDays={data.addedDays} range={range} isMonth={isMonth} />
                </div>
            </>}
            <div className="history-columns">
                <section className="history-table-panel">
                    <header>
                        <div><h2>Stage dates · all leads</h2><p className="history-muted">Original added date and first stage changes in the selected range. Open the Callback cell to see each recorded callback.</p></div>
                        <form className="history-search" onSubmit={event => { event.preventDefault(); setPage(1); setSearch(query.trim()); }}>
                            <input type="search" aria-label="Find a lead" placeholder="Name, company, phone or lead code"
                                value={query} maxLength={100} onChange={event => { setQuery(event.target.value); if (!event.target.value) { setPage(1); setSearch(''); } }} />
                            <button type="submit" aria-label="Search"><Search size={15} /></button>
                        </form>
                    </header>
                    {data?.total === 0 && <p className="history-status">No lead activity matched these filters.</p>}
                    {!!data?.total && <>
                        <div className="history-table-scroll" tabIndex={0} role="region" aria-label="Stage dates table">
                            <table>
                                <thead><tr><th scope="col">Lead</th>{stages.slice(0, 6).map(stage => <th key={stage} scope="col">
                                    <i className="history-dot" data-stage={stage} />{stage}</th>)}
                                    <th scope="col"><i className="history-dot" data-stage="Converted" />Converted / rejected</th></tr></thead>
                                <tbody>{data.leads.map(item => <tr key={item._id} data-selected={selected === item._id}>
                                    <th scope="row"><button type="button" aria-pressed={selected === item._id} onClick={() => setSelected(item._id)}>{item.name}</button>
                                        <small>{[item.code, item.service || item.company, item.archived && 'Archived'].filter(Boolean).join(' · ')}</small></th>
                                    {stages.slice(0, 6).map(stage => <td key={stage}>
                                        {stage === 'Callback' ? <CallbackDate value={item.dates.Callback} callbacks={item.callbacks} />
                                            : <StageDate value={item.dates[stage]} />}
                                    </td>)}
                                    <td>{item.dates.Converted && <div className="history-outcome"><StageDate value={item.dates.Converted} /></div>}
                                        {item.dates.Rejected && <div className="history-outcome rejected"><StageDate value={item.dates.Rejected} rejected /></div>}
                                        {!item.dates.Converted && !item.dates.Rejected && <StageDate />}</td>
                                </tr>)}</tbody>
                            </table>
                        </div>
                        <footer><span>Showing {(page - 1) * data.pageSize + 1}–{(page - 1) * data.pageSize + data.leads.length} of {data.total} leads</span>
                            <nav aria-label="History pages">
                                <button disabled={page === 1} onClick={() => setPage(value => value - 1)}>← Prev</button>
                                <button disabled={page >= data.pages} onClick={() => setPage(value => value + 1)}>Next →</button>
                            </nav></footer>
                    </>}
                </section>
                <aside className="history-detail" aria-label="Lead timeline" aria-live="polite">
                    {!row && <p className="history-muted">Select a lead to see its timeline.</p>}
                    {row && detailError && <p role="alert">{detailError}</p>}
                    {row && !detailError && (lead?._id === row._id
                        ? <LeadTimeline key={lead._id} lead={lead} row={row} kind={kind} /> : <p role="status">Loading timeline…</p>)}
                </aside>
            </div>
        </section>
    </Layout>;
}
