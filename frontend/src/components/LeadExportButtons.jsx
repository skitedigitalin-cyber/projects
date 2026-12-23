import { useState } from 'react';
import { downloadLeadExport } from '../utils/leadExport';

export default function LeadExportButtons({ leads, name, disabled = false }) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function download(format) {
        setBusy(true);
        setMessage('');
        try {
            await downloadLeadExport(format, leads, [], name);
            setMessage('Exported ' + leads.length + ' leads with all fields.');
        } catch {
            setMessage('Could not export leads. Please try again.');
        } finally {
            setBusy(false);
        }
    }
    return <div className="flex flex-wrap items-center gap-2" aria-label="Export all leads">
        {['csv', 'xlsx'].map(format => <button key={format} type="button"
            className="rounded-xl border border-[#e6e6e3] bg-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            disabled={disabled || busy || !leads.length} onClick={() => download(format)}
            title="Includes all leads and fields across every stage and page, regardless of search and date filters">
            Export {format === 'csv' ? 'CSV' : 'Excel'}
        </button>)}
        {(busy || message) && <span role="status" className="text-sm">{busy ? 'Preparing export…' : message}</span>}
    </div>;
}
