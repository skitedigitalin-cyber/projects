const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

const apply = process.argv.includes('--apply');
const envFile = path.resolve(__dirname, '../../.env');
const uri = process.env.MONGO_URI || (fs.existsSync(envFile) && dotenv.parse(fs.readFileSync(envFile)).MONGO_URI);

async function checkEmails(collection) {
    let invalid = 0;
    let duplicates = 0;
    const seen = new Set();
    for await (const { email, tenantId } of collection.find({}, { projection: { email: 1, tenantId: 1 } })) {
        if (!tenantId || typeof email !== 'string' || !email || email !== email.trim().toLowerCase()) {
            invalid++;
            continue;
        }
        const key = JSON.stringify([tenantId, email]);
        if (seen.has(key)) duplicates++;
        seen.add(key);
    }
    console.log(collection.collectionName, { invalid, duplicates });
    if (invalid || duplicates) throw new Error('Resolve invalid or duplicate workspace emails before migrating.');
}

async function main() {
    if (!uri) throw new Error('Set MONGO_URI for the intended database.');
    await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
    const db = mongoose.connection.db;
    const users = db.collection('users');
    const employees = db.collection('employees');
    await checkEmails(users);
    await checkEmails(employees);

    const globalEmailIndexes = (await users.indexes()).filter(index =>
        index.unique && Object.keys(index.key).length === 1 && index.key.email === 1
    );
    console.log('Global unique user email indexes:', globalEmailIndexes.map(index => index.name));
    if (!apply) {
        console.log('Read-only preflight complete. Deploy workspace-aware sign-in before running with --apply.');
        return;
    }

    const workspaceEmail = { email: 1, tenantId: 1 };
    await users.createIndex(workspaceEmail, { unique: true });
    await employees.createIndex(workspaceEmail, { unique: true });
    for (const { name } of globalEmailIndexes) await users.dropIndex(name);
    console.log('Workspace email indexes are in place.');
}

main().catch(error => {
    console.error('Workspace email migration failed:', error.code ?? error.name);
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
