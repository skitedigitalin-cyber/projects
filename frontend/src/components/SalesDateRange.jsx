import { useState } from 'react';
import './SalesWorkspace.css';

export default function SalesDateRange({ range, onApply, onClear, label = 'Date range (IST)' }) {
    const [draft, setDraft] = useState(range);
    return <form className="sales-date-range" aria-label={label} onSubmit={event => {
        event.preventDefault();
        onApply(draft);
    }}>
        <span>{label}</span>
        <label>From <input type="date" value={draft.from} max={draft.to || undefined} required={!onClear}
            onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>To <input type="date" value={draft.to} min={draft.from || undefined} required={!onClear}
            onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
        <button type="submit">Apply</button>
        {onClear && (draft.from || draft.to || range.from || range.to) && <button type="button" onClick={() => {
            setDraft({ from: '', to: '' });
            onClear();
        }}>Clear</button>}
    </form>;
}
