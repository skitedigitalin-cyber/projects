const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// Re-date late customer payments to the last day of the invoice's billing month.
// Read-only preflight by default; pass --apply to update records.
// Payments received within the billing month are left untouched (already credited correctly).
// Official receipts (receipts collection) keep the actual received date.

const apply = process.argv.includes('--apply');
const envFile = path.resolve(__dirname, '../../.env');
const uri = process.env.MONGO_URI || (fs.existsSync(envFile) && dotenv.parse(fs.readFileSync(envFile)).MONGO_URI);

const dayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

function istDay(value) {
    if (!value) return null;
    const date = new Date(value);
    return isNaN(date.getTime()) ? null : dayFormat.format(date);
}

function monthEndDay(month) {
    const [year, monthIndex] = month.split('-').map(Number);
    const last = new Date(Date.UTC(year, monthIndex, 0));
    return `${last.getUTCFullYear()}-${String(last.getUTCMonth() + 1).padStart(2, '0')}-${String(last.getUTCDate()).padStart(2, '0')}`;
}

const endDate = month => new Date(`${monthEndDay(month)}T00:00:00.000Z`);

async function main() {
    if (!uri) throw new Error('Set MONGO_URI for the intended database.');
    await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
    const db = mongoose.connection.db;
    const invoices = db.collection('invoices');
    const payments = db.collection('payments');

    const changes = [];
    const monthlyShift = new Map();

    const shift = (fromMonth, toMonth, amount) => {
        const key = `${fromMonth} -> ${toMonth}`;
        const entry = monthlyShift.get(key) || { key, entries: 0, amount: 0 };
        entry.entries++;
        entry.amount += amount || 0;
        monthlyShift.set(key, entry);
    };

    // 1) Invoice embedded payment history and lastPaymentDate
    const paidInvoices = await invoices.find({
        $or: [{ paidAmount: { $gt: 0 } }, { payments: { $exists: true, $ne: [] } }]
    }).project({ invoiceNumber: 1, invoiceDate: 1, date: 1, createdAt: 1, lastPaymentDate: 1, payments: 1, paidAmount: 1 }).toArray();

    for (const inv of paidInvoices) {
        const invoiceDay = istDay(inv.invoiceDate || inv.date || inv.createdAt);
        if (!invoiceDay) continue;
        const billingMonth = invoiceDay.slice(0, 7);
        const ops = {};
        let movedAmount = 0;

        (Array.isArray(inv.payments) ? inv.payments : []).forEach((payment, index) => {
            const payDay = istDay(payment.paymentDate || payment.date);
            if (payDay && payDay.slice(0, 7) > billingMonth) {
                ops[`payments.${index}.paymentDate`] = endDate(billingMonth);
                movedAmount += Number(payment.amount) || 0;
                shift(payDay.slice(0, 7), billingMonth, Number(payment.amount) || 0);
            }
        });

        const lastDay = istDay(inv.lastPaymentDate);
        const lastIsLate = lastDay && lastDay.slice(0, 7) > billingMonth;
        if (lastIsLate) ops.lastPaymentDate = endDate(billingMonth);

        if (Object.keys(ops).length) {
            if (lastIsLate && !(Array.isArray(inv.payments) && inv.payments.length)) {
                movedAmount += Number(inv.paidAmount) || 0;
                shift(lastDay.slice(0, 7), billingMonth, Number(inv.paidAmount) || 0);
            }
            changes.push({ collection: 'invoices', id: inv._id, invoiceNumber: inv.invoiceNumber || String(inv._id),
                billingMonth, creditDay: monthEndDay(billingMonth), ops });
        }
    }

    // 2) Payments ledger records linked to an invoice
    const linkedPayments = await payments.find({
        invoiceId: { $exists: true, $ne: null }, paymentType: 'Inward'
    }).project({ paymentDate: 1, invoiceId: 1, amount: 1 }).toArray();

    const invoiceCache = new Map();
    for (const record of linkedPayments) {
        const key = String(record.invoiceId);
        if (!invoiceCache.has(key)) {
            const inv = await invoices.findOne({ _id: record.invoiceId },
                { projection: { invoiceNumber: 1, invoiceDate: 1, date: 1, createdAt: 1 } });
            invoiceCache.set(key, inv || null);
        }
        const inv = invoiceCache.get(key);
        const invoiceDay = istDay(inv?.invoiceDate || inv?.date || inv?.createdAt);
        const payDay = istDay(record.paymentDate);
        if (!invoiceDay || !payDay) continue;
        const billingMonth = invoiceDay.slice(0, 7);
        if (payDay.slice(0, 7) > billingMonth) {
            changes.push({ collection: 'payments', id: record._id, invoiceNumber: inv?.invoiceNumber || key,
                billingMonth, creditDay: monthEndDay(billingMonth), fromDay: payDay, amount: record.amount });
        }
    }

    console.log(`Records to re-date: ${changes.length}`);
    console.log('Monthly income shifts (Accounts/Profit ledger):');
    for (const entry of [...monthlyShift.values()].sort((a, b) => a.key.localeCompare(b.key))) {
        console.log(`  ${entry.key}: ${entry.entries} payment(s), Rs ${entry.amount.toLocaleString('en-IN')}`);
    }
    for (const change of changes.slice(0, 10)) {
        console.log(`  ${change.collection} ${change.invoiceNumber}: credit to ${change.creditDay}`);
    }
    if (changes.length > 10) console.log(`  ... and ${changes.length - 10} more`);

    if (!apply) {
        console.log('Read-only preflight complete. Re-run with --apply to update these records.');
        return;
    }

    let updated = 0;
    for (const change of changes) {
        if (change.collection === 'invoices') {
            const result = await invoices.updateOne({ _id: change.id }, { $set: change.ops });
            updated += result.modifiedCount;
        } else {
            const result = await payments.updateOne({ _id: change.id },
                { $set: { paymentDate: endDate(change.billingMonth) } });
            updated += result.modifiedCount;
        }
    }
    console.log(`Applied: ${updated} record(s) re-dated to their billing month end.`);
}

main().catch(error => {
    console.error('Payment billing date migration failed:', error.code ?? error.message);
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
