const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(relative, deps) {
    const filename = path.join(__dirname, relative);
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { module, exports: module.exports,
        require: name => { if (!(name in deps)) throw new Error(name); return deps[name]; }, Date, console });
    return module.exports;
}
function response() {
    return { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
const user = { tenantId: 'workspace-a', userId: 'user-a' };
test('task eligibility scopes the assignee and tenant, excludes completed tasks, and checks tomorrow dates', async () => {
    let query;
    const none = { exists: async () => false };
    const { hasShiftTask } = load('../utils/shiftTasks.js', {
        '../models/Task': { exists: async q => { query = q; return true; } },
        '../models/WebDevProject': none, '../models/SEOProject': none, '../models/RobotriqLegacyTask': none,
        '../middleware/robotriqStaff': { tenantId: 'robotriq' }
    });
    assert.equal(await hasShiftTask(user, 'employee-a'), true);
    assert.equal(query.tenantId, user.tenantId);
    assert.equal(query.employeeId, 'employee-a');
    assert.deepEqual(Array.from(query.status.$in), ['Pending', 'In Progress']);
    const end = new Date('2026-12-08T18:29:59.999Z');
    await hasShiftTask(user, 'employee-a', end);
    assert.equal(query.$or[1].dueDate.$lte, end);
});
test('unfinished assigned project checklists qualify; no tasks do not', async () => {
    let projectQuery;
    const none = { exists: async () => false };
    const deps = { '../models/Task': none, '../models/WebDevProject': { exists: async q => { projectQuery = q; return true; } },
        '../models/SEOProject': none, '../models/RobotriqLegacyTask': none,
        '../middleware/robotriqStaff': { tenantId: 'robotriq' } };
    assert.equal(await load('../utils/shiftTasks.js', deps).hasShiftTask(user, 'employee-a'), true);
    assert.equal(projectQuery.assignedDeveloper, 'employee-a');
    assert.equal(projectQuery.tenantId, user.tenantId);
    deps['../models/WebDevProject'] = none;
    assert.equal(await load('../utils/shiftTasks.js', deps).hasShiftTask(user, 'employee-a'), false);
});
function attendanceController(hasTask, record) {
    return load('../controllers/attendanceController.js', {
        '../models/Attendance': { findOne: async () => record },
        '../models/Employee': { findOne: async () => ({ _id: 'employee-a' }) },
        '../utils/shiftTasks': { hasShiftTask: hasTask },
        '../middleware/robotriqStaff': { tenantId: 'robotriq' }
    });
}
test('shift in is rejected on the server without a task', async () => {
    const res = response();
    await attendanceController(async () => false).checkIn({ user }, res);
    assert.equal(res.code, 400);
    assert.match(res.body.message, /assign one before starting your shift/);
});
test('shift out succeeds after all tasks are completed and returns a tomorrow reminder', async () => {
    let saved = false;
    const record = { checkInTime: new Date(), save: async () => { saved = true; } };
    const res = response();
    await attendanceController(async () => false, record).checkOut({ user, body: { notes: 'Finished work', attendanceId: 'attendance-a' } }, res);
    assert.equal(res.code, 200);
    assert.equal(saved, true);
    assert.ok(record.checkOutTime);
    assert.match(res.body.taskReminder, /no tasks scheduled for tomorrow/);
});
test('shift out with tomorrow work has no reminder; lookup failure still permits checkout', async () => {
    for (const hasTask of [async () => true, async () => { throw new Error('lookup unavailable'); }]) {
        const res = response();
        await attendanceController(hasTask, { checkInTime: new Date(), save: async () => {} }).checkOut({ user,
            body: { notes: 'Finished work', attendanceId: 'attendance-a' } }, res);
        assert.equal(res.code, 200);
        if (res.body.taskReminder) assert.match(res.body.taskReminder, /could not check/);
        else assert.equal(res.body.taskReminder, null);
    }
});
test('self-created task ignores supplied ownership and completed status', async () => {
    let created;
    const none = {};
    const controller = load('../controllers/taskController.js', {
        '../models/Task': { create: async data => { created = data; return data; } },
        '../models/Employee': { findOne: async q => { assert.equal(q.tenantId, user.tenantId); return { _id: 'employee-a' }; } },
        '../models/SocialMediaProject': none, '../models/WebDevProject': none, '../models/SEOProject': none,
        '../models/User': none, '../middleware/robotriqStaff': { tenantId: 'robotriq' }
    });
    const res = response();
    await controller.createMyTask({ user, body: { title: 'My work', employeeId: 'other-employee', tenantId: 'other-tenant', status: 'Completed' } }, res);
    assert.equal(res.code, 201);
    assert.equal(created.employeeId, 'employee-a');
    assert.equal(created.tenantId, user.tenantId);
    assert.equal(created.status, undefined);
    for (const body of [{ title: ' ' }, { title: 'Work', dueDate: '2026-02-30' }]) {
        const invalid = response();
        await controller.createMyTask({ user, body }, invalid);
        assert.equal(invalid.code, 400);
    }
});

test('shift in starts normally with an unfinished task', async () => {
    let saved = false;
    function Attendance(data) { Object.assign(this, data); this.save = async () => { saved = true; }; }
    Attendance.findOne = async () => null;
    const controller = load('../controllers/attendanceController.js', {
        '../models/Attendance': Attendance,
        '../models/Employee': { findOne: async () => ({ _id: 'employee-a' }) },
        '../utils/shiftTasks': { hasShiftTask: async () => true },
        '../middleware/robotriqStaff': { tenantId: 'robotriq' }
    });
    const res = response();
    await controller.checkIn({ user }, res);
    assert.equal(res.code, 200);
    assert.equal(saved, true);
    assert.ok(res.body.attendance.checkInTime);
});
test('migrated Robotriq tasks use the authenticated staff owner and tenant', async () => {
    let query;
    const none = { exists: async () => false };
    const { hasShiftTask } = load('../utils/shiftTasks.js', {
        '../models/Task': none, '../models/WebDevProject': none, '../models/SEOProject': none,
        '../models/RobotriqLegacyTask': { exists: async q => { query = q; return true; } },
        '../middleware/robotriqStaff': { tenantId: 'robotriq' }
    });
    assert.equal(await hasShiftTask({ ...user, tenantId: 'robotriq' }, 'employee-a'), true);
    assert.equal(query.tenantId, 'robotriq');
    assert.equal(query.ownerType, 'staff');
    assert.equal(query.currentOwnerId, user.userId);
});
