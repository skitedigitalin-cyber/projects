const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Lead = require('../models/Lead');
const Tenant = require('../models/Tenant');
const growthLead = require('../controllers/growthLead');

test('Growth intake validates, scopes and deduplicates public submissions', async t => {
    const app = express();
    app.post('/api/public/growth', express.json({ limit: '16kb' }), growthLead);
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await require('node:events').once(server, 'listening');
    const skite = '6af2c94a9d29730751ed2d01';
    const tenant = { isActive: true, activeModules: ['sales'], status: 'active', validUntil: new Date(Date.now() + 60000) };
    t.mock.method(Tenant, 'findById', async id => {
        assert.equal(id, skite);
        return tenant;
    });
    const saved = new Map();
    t.mock.method(Lead.prototype, 'save', async function () {
        await this.validate();
        if (saved.has(this.id)) throw Object.assign(new Error(), { code: 11000, keyValue: { _id: this._id } });
        saved.set(this.id, this);
    });
    const form = {
        name: 'Sample', company: 'Test', city: 'Chennai', email: 'test@example.com', phone: '+91 9876543210',
        years: '2 – 5 years', industry: 'Education', revenue: '₹50 Lakhs+', role: 'Manager',
        budget: 'Under ₹25,000', goal: 'Grow', website_type: 'Static', services: ['SEO', 'Video Editing'],
        tenantId: 'other', leadSource: 'Meta', assignedSalesperson: 'other', leadStatus: 'Converted'
    };
    async function post(fields = {}, origin = 'https://form.skitedigital.in') {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/public/growth', {
            method: 'POST', headers: { origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...form, ...fields })
        });
        return response.status;
    }
    assert.equal(await post({}, 'https://example.com'), 403);
    for (const input of [{ fax: 'bot' }, { phone: '123' }, { email: {} }, { services: ['other'] }, { years: '' }]) {
        assert.equal(await post(input), 400);
    }
    assert.equal(await post(), 201);
    assert.equal(await post(), 200);
    assert.equal(saved.size, 1);
    const lead = [...saved.values()][0].toObject();
    assert.equal(String(lead.tenantId), skite);
    assert.equal(lead.leadSource, 'Growth Leads');
    assert.equal(lead.leadStatus, 'New');
    assert.equal(lead.assignedSalesperson, undefined);
    assert.equal(lead.serviceType, 'SEO');
    assert.deepEqual(lead.growthForm, { role: form.role, years: form.years, revenue: form.revenue,
        budget: form.budget, goal: form.goal, websiteType: 'Static', services: form.services });
    assert.equal(await post({ services: [] }), 201);
    const current = { services: undefined, challenges: '  Too few repeat orders  ' };
    assert.equal(await post(current), 201);
    assert.equal(await post(current), 200);
    const latest = [...saved.values()].at(-1);
    assert.equal(latest.growthForm.challenges, 'Too few repeat orders');
    assert.equal(latest.growthForm.goal, form.goal);
    assert.equal(latest.growthForm.services, undefined);
    assert.equal(latest.serviceType, undefined);
    assert.equal(await post({ challenges: {} }), 400);
    assert.equal(await post({ challenges: 'x'.repeat(3001) }), 400);
    tenant.isActive = false;
    assert.equal(await post(), 503);
    tenant.isActive = true;
    tenant.status = 'trial';
    t.mock.method(Lead, 'countDocuments', async () => 50);
    assert.equal(await post({ name: 'Another' }), 403);
    for (let i = 0; i < 30; i++) await post({ fax: 'spam' });
    assert.equal(await post(), 429);
});
