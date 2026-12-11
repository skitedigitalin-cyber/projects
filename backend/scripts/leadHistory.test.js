const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const Lead = require('../models/Lead');
const User = require('../models/User');
const { TrainingLead } = require('../models/RobotriqTrainingHistory');
const { SalesLead, DirectEnquiry } = require('../models/RobotriqEnquiry');
const { changes, stageFields } = require('../utils/leadHistory');
const { updateLead } = require('../controllers/leadController');
const skite = '6af2c94a9d29730751ed2d01';
const robotriq = '6afd35731172da4b0de9a48e';
const id = '111111111111111111111111';

 test('history records only real changes with the server timestamp', () => {
    const at = new Date('2026-12-02T09:10:11Z');
    assert.deepEqual(changes({ leadStatus: 'New' }, { leadStatus: 'New', notes: 'changed' }, stageFields, at), []);
    assert.deepEqual(changes({ leadStatus: 'New' }, { leadStatus: 'Qualified' }, stageFields, at),
        [{ field: 'leadStatus', from: 'New', to: 'Qualified', at }]);
    for (const Model of [Lead, TrainingLead, SalesLead, DirectEnquiry]) {
        assert.equal(Model.schema.path('pipelineHistory').options.select, false);
        const row = new Model({ pipelineHistory: [{ field: 'status', to: 'New', at }] });
        assert.equal(row.toJSON().pipelineHistory, undefined);
    }
});

 test('stage updates append history atomically and ignore forged history and timestamps', async t => {
    t.mock.method(Lead, 'findOne', () => ({ select: () => ({ lean: async () => ({ leadStatus: 'New', callStatus: 'Lead' }) }) }));
    let written;
    t.mock.method(Lead, 'findOneAndUpdate', async (filter, update) => { written = { filter, update }; return { _id: id }; });
    const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
    await updateLead({ params: { id }, user: { tenantId: skite, role: 'Sales' }, body: {
        leadStatus: 'Qualified', callHistory: [{ status: 'fake' }], pipelineHistory: [{ to: 'fake' }], createdAt: '2000-01-01',
        'pipelineHistory.0.to': 'fake', tenantId: robotriq
    } }, res);
    assert.equal(res.code, undefined);
    assert.equal(written.filter.tenantId, skite);
    assert.equal(written.filter.leadStatus, 'New');
    assert.equal(written.update.$set.pipelineHistory, undefined);
    assert.equal(written.update.$set.createdAt, undefined);
    assert.equal(written.update.$set.callHistory, undefined);
    assert.equal(written.update.$set['pipelineHistory.0.to'], undefined);
    assert.equal(written.update.$push.pipelineHistory.$each[0].to, 'Qualified');
    assert.ok(written.update.$push.pipelineHistory.$each[0].at instanceof Date);
    await updateLead({ params: { id }, user: { tenantId: skite }, body: { callStatus: 'Not Attend' } }, res);
    assert.equal(written.update.$push.pipelineHistory.$each[0].field, 'callStatus');
    assert.equal(written.update.$push.pipelineHistory.$each[0].from, 'Lead');
    await updateLead({ params: { id }, user: { tenantId: skite }, body: { leadStatus: 'New' } }, res);
    assert.equal(written.update.$push, undefined);
});

 test('history API enforces active admins, tenant isolation, pagination and literal search', async t => {
    let active = true;
    t.mock.method(User, 'exists', async filter => {
        assert.equal(filter.role, 'Admin'); assert.equal(filter.isActive, true); return active;
    });
    const app = express();
    app.use('/api/leads/history', require('../middleware/authMiddleware'), require('../routes/leadHistoryRoutes'));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    const base = 'http://127.0.0.1:' + server.address().port + '/api/leads/history';
    async function request(path = '', role = 'Admin', tenantId = skite, token = true) {
        return fetch(base + path, { headers: token ? { Authorization: 'Bearer ' + jwt.sign({ userId: id, role, tenantId }, process.env.JWT_SECRET || 'skite_secret_key') } : {} });
    }
    assert.equal((await request('', 'Admin', skite, false)).status, 401);
    for (const role of ['Employee', 'Sales', 'CEO']) assert.equal((await request('', role)).status, 403);
    assert.equal((await request('', 'Admin', id)).status, 403);
    active = false; assert.equal((await request()).status, 403); active = true;
    assert.equal((await request('?kind=training')).status, 400);
    assert.equal((await request('?kind=constructor')).status, 400);
    assert.equal((await request('?page=-1')).status, 400);
    for (const [kind, Model] of [['leads', Lead], ['training', TrainingLead], ['sales', SalesLead], ['enquiries', DirectEnquiry]]) {
        t.mock.method(Model, 'findOne', scope => {
            assert.equal(scope.tenantId, robotriq); assert.equal(scope._id, id);
            return { select(fields) { assert.equal(fields, '+pipelineHistory'); return { lean: async () => null }; } };
        });
        assert.equal((await request('/' + id + '?kind=' + kind, 'Admin', robotriq)).status, 404);
    }
    let filter;
    t.mock.method(Lead, 'find', scope => {
        filter = scope;
        return { select: () => ({ sort: () => ({ skip: count => {
            assert.equal(count, 30); return { limit: count => { assert.equal(count, 30); return { lean: async () => [] }; } };
        } }) }) };
    });
    t.mock.method(Lead, 'countDocuments', async () => 35);
    const response = await request('?page=2&q=' + encodeURIComponent('A.*(test)'));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).pages, 2);
    assert.equal(filter.tenantId, skite);
    const pattern = new RegExp(filter.$or[0].customerName.$regex, 'i');
    assert.ok(pattern.test('A.*(test)'));
    assert.ok(!pattern.test('Aanythingtest'));

    assert.equal((await request('?from=2026-11-31&to=2026-12-01')).status, 400);
    assert.equal((await request('?from=2026-12-02&to=2026-12-01')).status, 400);
    const rows = Array.from({ length: 10 }, (_, index) => ({
        _id: String(index), customerName: index === 8 ? '=HYPERLINK("test")' : 'Lead ' + index,
        leadSource: index === 9 ? 'Cold Call' : 'Meta Ads',
        serviceType: 'Web Development',
        createdAt: new Date('2026-11-29T18:30:00.000Z'),
        callHistory: [{ status: 'Called', date: '2026-11-30T18:30:00.000Z' }],
        pipelineHistory: [
            { field: 'callStatus', from: 'Called', to: 'Callback (1)', at: new Date('2026-12-01T18:29:59.999Z') },
            { field: 'leadStatus', to: 'Qualified', at: new Date('2026-12-01T18:30:00.000Z') }
        ]
    }));
    rows[0].createdAt = new Date('2026-11-30T18:30:00.000Z');
    t.mock.method(Lead, 'find', scope => {
        assert.equal(scope.tenantId, skite);
        assert.deepEqual(scope.$and[0].$or[0].createdAt, {
            $gte: new Date('2026-11-30T18:30:00.000Z'), $lt: new Date('2026-12-01T18:30:00.000Z')
        });
        return { select: () => ({ sort: () => ({ lean: () => ({ cursor: async function* () { yield* rows; } }) }) }) };
    });
    const reportPath = '?from=2026-12-01&to=2026-12-01&channel=Meta%20Leads&service=Web%20Development';
    const report = await (await request(reportPath + '&page=2')).json();
    assert.equal(report.total, 9);
    assert.equal(report.pages, 2);
    assert.equal(report.leads[0]._id, '8');
    assert.equal(report.leads[0].dates.Callback, '2026-12-01T18:29:59.999Z');
    assert.equal(report.leads[0].dates.Added, '2026-11-29T18:30:00.000Z');
    assert.equal(report.counts.Added, 1);
    assert.equal(report.counts.Called, 9);
    assert.equal(report.counts.Qualified, 0);
    assert.deepEqual(report.addedDays, { '2026-12-01': 1 });
    assert.deepEqual(report.channels, ['Cold Leads', 'Meta Leads']);
    const exported = await request(reportPath + '&format=csv');
    assert.match(exported.headers.get('content-type'), /text\/csv/);
    const csv = await exported.text();
    assert.equal(csv.split('\r\n').length, 10);
    assert.ok(csv.includes('Called (IST)'));
    assert.ok(csv.includes("'=HYPERLINK"));
});

 test('Robotriq training status changes append once and cannot accept client history', async t => {
    t.mock.method(User, 'findOne', () => ({ select: () => ({ lean: async () => ({ role: 'Admin' }) }) }));
    t.mock.method(TrainingLead, 'findOne', scope => {
        assert.equal(scope.tenantId, robotriq);
        return { select: () => ({ lean: async () => ({ callStatus: 'Pending', updatedAt: new Date('2026-12-01') }) }) };
    });
    let update;
    t.mock.method(TrainingLead, 'updateOne', async (scope, values) => {
        assert.equal(scope.tenantId, robotriq); assert.equal(scope._id, id); update = values; return { matchedCount: 1 };
    });
    const app = express(); app.use(express.json());
    app.use('/training', require('../routes/robotriqTrainingLeadRoutes'));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    const token = jwt.sign({ tenantId: robotriq, userId: id, role: 'Admin' }, process.env.JWT_SECRET || 'skite_secret_key');
    async function change(callStatus) {
        return fetch('http://127.0.0.1:' + server.address().port + '/training/' + id, { method: 'PATCH',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ callStatus, pipelineHistory: [{ to: 'forged' }] }) });
    }
    assert.equal((await change('Attend 1')).status, 204);
    assert.equal(update.$set.pipelineHistory, undefined);
    assert.equal(update.$push.pipelineHistory.$each.length, 1);
    assert.equal(update.$push.pipelineHistory.$each[0].from, 'Pending');
    assert.equal(update.$inc.attendCount, 1);
    assert.equal((await change('Pending')).status, 204);
    assert.equal(update.$push, undefined);
});

 test('later stage activity keeps the original added date without inventing activity', () => {
    const { reportRow, parseDay, dayMs } = require('../utils/leadHistoryReport');
    const lead = { createdAt: '2026-12-08T04:30:00Z', pipelineHistory: [
        { field: 'callStatus', from: 'Lead', to: 'Not Attend', at: '2026-12-09T05:30:00Z' }
    ] };
    const from = parseDay('2026-12-09');
    const row = reportRow(lead, from, from + dayMs);
    assert.equal(row.dates.Added, lead.createdAt);
    assert.equal(row.dates['Not attend'], lead.pipelineHistory[0].at);
    assert.equal(row.dates.Called, undefined);
    assert.equal(reportRow(lead, from + dayMs, from + 2 * dayMs), null);
    assert.equal(reportRow({ ...lead, createdAt: undefined }, from, from + dayMs).dates.Added, undefined);
});
