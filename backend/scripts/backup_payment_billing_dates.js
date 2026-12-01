const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// Read-only backup of records that migrate_payment_billing_dates.js will re-date.
// Writes full documents to a timestamped JSON file so original dates can be restored.

const envFile = path.resolve(__dirname, '../../.env');
const uri = process.env.MONGO_URI || (fs.existsSync(envFile) && dotenv.parse(fs.readFileSync(envFile)).MONGO_URI);

const dayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

function istMonth(value) {
    if (!value) return null;
    const date = new Date(value);
    return isNaN(date.getTime()) ? null : dayFormat.format(date).slice(0, 7);
}

async function main() {
    if (!uri) throw new Error('Set MONGO_URI for the intended database.');
    await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
    const db = mongoose.connection.db;
    const invoices = db.collection('invoices');
    const payments = db.collection('payments');

    const invoiceIds = new Set();
    const paymentIds = new Set();

    const paidInvoices = await invoices.find({
        $or: [{ paidAmount: { $gt: 0 } }, { payments: { $exists: true, $ne: [] } }]
    }).project({ invoiceDate: 1, date: 1, createdAt: 1, lastPaymentDate: 1, payments: 1, paidAmount: 1 }).toArray();

    for (const inv of paidInvoices) {
        const billingMonth = istMonth(inv.invoiceDate || inv.date || inv.createdAt);
        if (!billingMonth) continue;
        let affected = false;
        for (const payment of Array.isArray(inv.payments) ? inv.payments : []) {
            const payMonth = istMonth(payment.paymentDate || payment.date);
            if (payMonth && payMonth > billingMonth) { affected = true; break; }
        }
        if (!affected && istMonth(inv.lastPaymentDate) > billingMonth) affected = true;
        if (affected) invoiceIds.add(String(inv._id));
    }

    const linkedPayments = await payments.find({
        invoiceId: { $exists: true, $ne: null }, paymentType: 'Inward'
    }).project({ paymentDate: 1, invoiceId: 1 }).toArray();

    const invoiceCache = new Map();
    for (const record of linkedPayments) {
        const key = String(record.invoiceId);
        if (!invoiceCache.has(key)) {
            const inv = await invoices.findOne({ _id: record.invoiceId },
                { projection: { invoiceDate: 1, date: 1, createdAt: 1 } });
            invoiceCache.set(key, inv || null);
        }
        const inv = invoiceCache.get(key);
        const billingMonth = istMonth(inv?.invoiceDate || inv?.date || inv?.createdAt);
        const payMonth = istMonth(record.paymentDate);
        if (billingMonth && payMonth && payMonth > billingMonth) {
            paymentIds.add(String(record._id));
            invoiceIds.add(key);
        }
    }

    const backupInvoices = invoiceIds.size
        ? await invoices.find({ _id: { $in: [...invoiceIds].map(id => new mongoose.Types.ObjectId(id)) } }).toArray()
        : [];
    const backupPayments = paymentIds.size
        ? await payments.find({ _id: { $in: [...paymentIds].map(id => new mongoose.Types.ObjectId(id)) } }).toArray()
        : [];

    const backup = {
        createdAt: new Date().toISOString(),
        purpose: 'Pre-migration backup for migrate_payment_billing_dates.js',
        invoices: backupInvoices,
        payments: backupPayments
    };

    const outPath = path.resolve(__dirname, `payment_billing_dates_backup_${Date.now()}.json`);
    fs.writeFileSync(outPath, JSON.stringify(backup, null, 2));
    console.log(`Backed up ${backupInvoices.length} invoice(s) and ${backupPayments.length} payment(s) to:`);
    console.log(outPath);
    await mongoose.disconnect();
}

main().catch(error => {
    console.error('Backup failed:', error.code ?? error.message);
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
