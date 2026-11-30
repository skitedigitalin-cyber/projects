const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const { login } = require('../controllers/authController');

test('workspace login isolates accounts and preserves legacy and CEO sign-in', async t => {
    const email = 'shared@example.com';
    const tenants = [
        { _id: 'skite-id', subDomain: 'skitedigital' },
        { _id: 'robotriq-id', subDomain: 'robotriq' }
    ];
    const users = tenants.map((tenant, index) => ({
        _id: 'user-' + index, tenantId: tenant._id, email,
        password: bcrypt.hashSync('password-' + index, 4),
        isActive: true, role: index ? 'Employee' : 'Admin'
    }));
    t.mock.method(User, 'find', filter => ({
        limit: limit => users.filter(user =>
            Object.entries(filter).every(([key, value]) => user[key] === value)).slice(0, limit)
    }));
    t.mock.method(Tenant, 'findOne', filter => ({
        select: () => tenants.find(tenant => tenant.subDomain === filter.subDomain)
    }));
    t.mock.method(Tenant, 'findById', id => tenants.find(tenant => tenant._id === id));

    async function signIn(password, workspace, address = ' SHARED@example.com ') {
        const res = {
            statusCode: 200,
            status(code) { this.statusCode = code; return this; },
            json(data) { this.data = data; return this; }
        };
        await login({ body: { email: address, password, workspace } }, res);
        return res;
    }

    const ambiguous = await signIn('password-0');
    assert.equal(ambiguous.statusCode, 409);
    assert.equal(ambiguous.data.code, 'WORKSPACE_REQUIRED');

    for (const [index, tenant] of tenants.entries()) {
        const res = await signIn('password-' + index, tenant.subDomain);
        assert.equal(res.statusCode, 200);
        const session = jwt.decode(res.data.token);
        assert.equal(session.tenantId, tenant._id);
        assert.equal(session.userId, users[index]._id);
        assert.equal(session.role, users[index].role);
    }

    assert.equal((await signIn('password-0', 'robotriq')).statusCode, 401);
    users[1].isActive = false;
    assert.equal((await signIn('password-1', 'robotriq')).statusCode, 403);
    assert.equal((await signIn('password-0', 'skitedigital')).statusCode, 200);

    users.pop();
    assert.equal((await signIn('password-0')).statusCode, 200);

    users.push({ ...users[0], email: 'ceo@skiteprime.com', role: 'CEO' });
    const ceo = await signIn('password-0', undefined, 'ceo@skite.com');
    assert.equal(ceo.statusCode, 200);
    assert.equal(jwt.decode(ceo.data.token).role, 'CEO');
});
test('onboarding looks up email in the signed-in workspace and saves the linked records together', async t => {
    const mongoose = require('mongoose');
    const Employee = require('../models/Employee');
    const { createEmployee } = require('../controllers/employeeController');
    const tenantId = new mongoose.Types.ObjectId();
    const email = 'shared@example.com';
    const session = {};
    const writes = [];

    t.mock.method(Tenant, 'findById', async id => {
        assert.equal(id, tenantId);
        return { status: 'active' };
    });
    for (const Model of [User, Employee]) {
        t.mock.method(Model, 'exists', async filter => {
            assert.deepEqual(filter, { tenantId, email });
            return null;
        });
        t.mock.method(Model.prototype, 'save', async function (options) {
            assert.equal(options.session, session);
            assert.equal(String(this.tenantId), String(tenantId));
            assert.equal(this.email, email);
            writes.push(this);
        });
    }
    t.mock.method(Employee, 'findOne', async filter => {
        assert.deepEqual(filter, { tenantId, employeeId: 'EMP-001' });
        return null;
    });
    t.mock.method(mongoose.connection, 'transaction', callback => callback(session));

    const res = {
        status(code) { this.statusCode = code; return this; },
        json(data) { this.data = data; return this; }
    };
    await createEmployee({
        user: { tenantId },
        employeeManager: { role: 'Admin' },
        body: { email: 'SHARED@example.com', employeeId: 'EMP-001', password: 'test-password' }
    }, res);

    assert.equal(res.statusCode, 201, JSON.stringify(res.data));
    assert.equal(writes.length, 2);
    assert.equal(String(writes[1].userId), String(writes[0]._id));
});
