import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import axios from 'axios';
import { History } from 'lucide-react';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { getWorkspaceBrand } from '../utils/workspaceBrand';
import API_BASE_URL from '../api';
import './LeadHistory.css';

const api = API_BASE_URL + '/api/leads/history';
const label = field => ({ leadStatus: 'Pipeline stage', leadStage: 'Lead stage', callStatus: 'Call status',
    followUpStatus: 'Follow-up status', followUpAction: 'Follow-up action', dealClosed: 'Deal closed',
    status: 'Pipeline stage', leadId: 'Lead code', codeNo: 'Lead code', enquiryId: 'Enquiry code' }[field]
    || field.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase()));
const timestamp = value => value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value))
    : 'Timestamp unavailable';
const omitted = new Set(['_id', '__v', 'tenantId', 'pipelineHistory', 'callHistory', 'assignedSalesperson',
    'assignedEmployee', 'legacyAssignedEmployee', 'currentLeadId', 'customer', 'paymentScreenshot']);

export default function LeadHistory() {
    const { user } = useAuth();
    const brand = getWorkspaceBrand(user);
    const allowed = user?.role === 'Admin' && ['skite', 'robotriq'].includes(brand);
    const [kind, setKind] = useState('leads');
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [selected, setSelected] = useState('');
    const [lead, setLead] = useState(null);
    const [error, setError] = useState('');
    const [detailError, setDetailError] = useState('');
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        if (!allowed) return;
        const controller = new AbortController();
        setData(null);
        setError('');
        axios.get(api, { params: { kind, page, q: search }, signal: controller.signal })
            .then(({ data: result }) => { if (!controller.signal.aborted) setData(result); })
            .catch(error => { if (!controller.signal.aborted) setError(error.response?.data?.message || 'Could not load lead history.'); });
        return () => controller.abort();
    }, [allowed, kind, page, search, refresh]);

    useEffect(() => {
        if (!allowed || !selected) return;
        const controller = new AbortController();
        setLead(null);
        setDetailError('');
        axios.get(api + '/' + selected, { params: { kind }, signal: controller.signal })
            .then(({ data: result }) => { if (!controller.signal.aborted) setLead(result); })
            .catch(error => { if (!controller.signal.aborted) setDetailError(error.response?.data?.message || 'Could not load this lead.'); });
        return () => controller.abort();
    }, [allowed, selected, kind, refresh]);

    if (!allowed) return <Navigate to="/dashboard" replace />;
    const firstTracked = Math.min(...(lead?.pipelineHistory || []).map(event => Date.parse(event.at)).filter(Number.isFinite));
    const olderCalls = (lead?.callHistory || []).filter(event => event && typeof event === 'object'
        && typeof event.status === 'string' && Number.isFinite(Date.parse(event.date)) && Date.parse(event.date) < firstTracked)
        .map(event => ({ field: 'Previous call status', to: event.status, at: event.date }));
    const events = lead ? [
        { field: 'created', at: lead.createdAt },
        ...olderCalls,
        ...(lead.pipelineHistory || []),
        ...(lead.convertedAt && !(lead.pipelineHistory || []).some(event => event.to === 'Converted')
            ? [{ field: 'conversion', at: lead.convertedAt }] : [])
    ].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)) : [];

    return <Layout workspace compactTools>
        <section className="lead-history">
            <header><div><p>Admin · Lead history</p><h1><History size={24} /> Lead timeline</h1>
                <p>Creation and recorded pipeline changes · All times in IST</p></div>
                <button type="button" onClick={() => setRefresh(value => value + 1)}>Refresh</button></header>
            <form className="lead-history-filters" onSubmit={event => { event.preventDefault(); setPage(1); setSearch(query.trim()); setSelected(''); }}>
                <label>Lead type<select value={kind} onChange={event => { setKind(event.target.value); setPage(1); setSelected(''); }}>
                    <option value="leads">Sales &amp; Leads</option>
                    {brand === 'robotriq' && <><option value="training">Training leads</option><option value="sales">Sales enquiries</option>
                        <option value="enquiries">Direct enquiries</option></>}
                </select></label>
                <label>Find a lead<input value={query} onChange={event => setQuery(event.target.value)} maxLength={100} placeholder="Name, company, phone or lead code" /></label>
                <button>Search</button>
            </form>
            {error && <p role="alert">{error}</p>}
            {!data && !error && <p role="status">Loading leads…</p>}
            <div className="lead-history-columns">
                <section aria-label="Leads">
                    {data && <p>{data.total} leads</p>}
                    {data?.leads.length === 0 && <p>No matching leads.</p>}
                    <ul className="lead-history-list">{data?.leads.map(row => <li key={row._id}>
                        <button type="button" aria-pressed={selected === row._id} onClick={() => setSelected(row._id)}>
                            <strong>{row.customerName || row.name}</strong>
                            <span>{row.leadId || row.codeNo || row.enquiryId} · {row.companyName || row.company || row.mobileNumber || row.mobile || row.phone || 'Individual'}</span>
                            <span>{row.leadStatus || row.status || row.callStatus || 'Lead'}{row.archivedAt ? ' · Archived' : ''}</span>
                            <small>Created: {timestamp(row.createdAt)}</small>
                        </button>
                    </li>)}</ul>
                    {data && <nav aria-label="History pages" className="lead-history-pagination">
                        <button disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button>
                        <span>{page} / {data.pages}</span>
                        <button disabled={page >= data.pages} onClick={() => setPage(value => value + 1)}>Next</button>
                    </nav>}
                </section>
                <section aria-label="Lead details and timeline" aria-live="polite">
                    {!selected && <p>Select a lead to see its details and timeline.</p>}
                    {selected && !lead && !detailError && <p role="status">Loading timeline…</p>}
                    {selected && detailError && <p role="alert">{detailError}</p>}
                    {lead && selected && <>
                        <h2>{lead.customerName || lead.name}</h2>
                        <h3>Pipeline timeline</h3>
                        <p className="lead-history-note">Older stage changes appear only when a timestamp was recorded. Tracking begins with changes saved after this feature was added.</p>
                        <ol className="lead-history-timeline">{events.map((event, index) => <li key={index}>
                            <strong>{event.field === 'created' ? 'Lead created' : event.field === 'conversion' ? 'Converted' : label(event.field)}</strong>
                            {!['created', 'conversion'].includes(event.field) && <p>{event.from ? event.from + ' → ' : 'Initial: '}{event.to || 'Cleared'}</p>}
                            <time dateTime={event.at || undefined}>{timestamp(event.at)}</time>
                        </li>)}</ol>
                        <h3>Lead details</h3>
                        <dl className="lead-history-details">{Object.entries(lead).filter(([key, value]) => !omitted.has(key) && value !== null && value !== '' && value !== undefined)
                            .flatMap(([key, value]) => typeof value === 'object' && !Array.isArray(value)
                                ? Object.entries(value).filter(([, item]) => item !== '' && item != null).map(([field, item]) => [key + ' ' + field, item]) : [[key, value]])
                            .filter(([, value]) => typeof value !== 'object')
                            .map(([key, value]) => <div key={key}><dt>{label(key)}</dt><dd>{key.endsWith('At') ? timestamp(value) : String(value)}</dd></div>)}
                        </dl>
                    </>}
                </section>
            </div>
        </section>
    </Layout>;
}
