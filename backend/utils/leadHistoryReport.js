const stages = ['Added', 'Called', 'Callback', 'Not attend', 'Qualified', 'Appointment', 'Converted', 'Rejected'];
const transitions = [['Added', 'Called'], ['Called', 'Qualified'], ['Qualified', 'Appointment'], ['Added', 'Converted']];
const dayMs = 86400000;
const indiaDay = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'Asia/Kolkata' });
const millis = value => value instanceof Date ? +value : Date.parse(value);

function parseDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const utc = new Date(value);
    return Number.isFinite(+utc) && utc.toISOString().slice(0, 10) === value
        ? Date.parse(value + 'T00:00:00+05:30') : NaN;
}

function stageFor(value) {
    switch (String(value || '').trim().toLowerCase().replace(/\s*\(\d+\)$/, '')) {
        case 'called': return 'Called';
        case 'callback': return 'Callback';
        case 'not attend':
        case 'not attended': return 'Not attend';
        case 'qualified': return 'Qualified';
        case 'appointment': return 'Appointment';
        case 'convert':
        case 'converted':
        case 'sale created': return 'Converted';
        case 'rejected':
        case 'lost': return 'Rejected';
        default: return undefined;
    }
}

function historyEvents(lead) {
    const tracked = lead.pipelineHistory || [];
    const callCutoff = tracked.reduce((earliest, event) => event.field === 'callStatus' && Number.isFinite(millis(event.at))
        ? Math.min(earliest, millis(event.at)) : earliest, Infinity);
    const legacyCalls = (lead.callHistory || []).filter(event => event && (event.status || event.callStatus) && millis(event.date) < callCutoff)
        .map(event => ({ field: 'callStatus', to: event.status || event.callStatus, at: event.date }));
    const events = [
        { field: 'created', at: lead.createdAt, stage: 'Added' },
        ...legacyCalls,
        ...tracked.filter(event => event.from || millis(event.at) !== millis(lead.createdAt) || stageFor(event.to)),
    ];
    if (lead.convertedAt && !tracked.some(event => stageFor(event.to) === 'Converted')) {
        events.push({ field: 'conversion', to: 'Converted', at: lead.convertedAt });
    }
    const seen = new Set();
    return events.filter(event => Number.isFinite(millis(event.at)))
        .sort((a, b) => millis(a.at) - millis(b.at))
        .flatMap(event => {
            const stage = event.stage || stageFor(event.to);
            const key = millis(event.at) + ':' + stage;
            if (stage && seen.has(key)) return [];
            if (stage) seen.add(key);
            return [{ ...event, stage }];
        });
}

function reportRow(lead, from, end) {
    const events = historyEvents(lead);
    const dates = {};
    let active = false;
    for (const event of events) {
        const at = millis(event.at);
        if (at < from || at >= end) continue;
        active = true;
        if (event.stage && !dates[event.stage]) dates[event.stage] = event.at;
    }
    // The call log includes repeat saves that do not change the pipeline status.
    const loggedCallbacks = (lead.callHistory || [])
        .map(entry => ({ status: entry?.status || entry?.callStatus, at: entry?.date }))
        .filter(entry => stageFor(entry.status) === 'Callback' && Number.isFinite(millis(entry.at)));
    const loggedStatuses = new Set(loggedCallbacks.map(entry => entry.status));
    const callbacks = [
        ...loggedCallbacks,
        ...events.filter(event => event.stage === 'Callback' &&
            (!loggedStatuses.has(event.to) || (event.from === '' && millis(event.at) === millis(lead.createdAt))))
            .map(event => ({ status: event.to, at: event.at }))
    ].filter(entry => millis(entry.at) >= from && millis(entry.at) < end)
        .sort((a, b) => millis(a.at) - millis(b.at));
    if (!active && !callbacks.length) return null;
    if (callbacks.length) dates.Callback = callbacks[0].at;
    // Creation remains visible even when only a later stage falls in the range.
    const created = events.find(event => event.field === 'created');
    if (created) dates.Added = created.at;
    const durations = transitions.map(([start, finish]) => {
        if (!dates[finish]) return null;
        const finishAt = millis(dates[finish]);
        const first = events.find(event => event.stage === start && millis(event.at) <= finishAt);
        return first ? finishAt - millis(first.at) : null;
    });
    return { dates, durations, callbacks };
}

function channelFor(lead) {
    const source = (lead.leadSource || lead.source || lead.reference || '').trim();
    if (['Meta', 'Meta Ads', 'Meta Leads'].includes(source)) return 'Meta Leads';
    if (['Cold', 'Cold Call', 'Cold Leads'].includes(source)) return 'Cold Leads';
    return source;
}

function csvCell(value) {
    const raw = String(value ?? '');
    const safe = /^[\t\r\n]|^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
}

module.exports = { stages, transitions, dayMs, indiaDay, parseDay, historyEvents, reportRow, channelFor, csvCell };
