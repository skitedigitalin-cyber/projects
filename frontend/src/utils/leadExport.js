// Keep nested legacy data and history intact as JSON in a single spreadsheet cell.
export function leadExportRows(leads, reminders = []) {
    const byLead = new Map();
    for (const reminder of reminders) {
        const key = String(reminder.leadId);
        if (!byLead.has(key)) byLead.set(key, []);
        byLead.get(key).push(reminder);
    }
    const fields = [...new Set(leads.flatMap(lead => Object.keys(lead)))];
    const headers = [...fields, 'Follow-up reminders'];
    const cell = value => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return [headers, ...leads.map(lead => [...fields.map(key => cell(lead[key])),
        JSON.stringify(byLead.get(String(lead._id)) || [])])];
}

export async function downloadLeadExport(format, leads, reminders = [], name = 'robotriq-all-training-leads') {
    const rows = leadExportRows(leads, reminders);
    const filename = name.replace(/[^a-z0-9-]/gi, '-').toLowerCase() + '-' + new Date().toISOString().slice(0, 10);
    if (format === 'xlsx') {
        const XLSX = await import('xlsx');
        const sheet = XLSX.utils.aoa_to_sheet(rows);
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, sheet, 'All leads');
        XLSX.writeFile(book, filename + '.xlsx');
        return;
    }
    // Neutralize spreadsheet formulas while preserving quoted commas and newlines.
    const quote = value => '"' + (/^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value).replace(/"/g, '""') + '"';
    const csv = '\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
