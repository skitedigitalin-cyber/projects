const Task = require('../models/Task');
const WebDevProject = require('../models/WebDevProject');
const SEOProject = require('../models/SEOProject');
const LegacyTask = require('../models/RobotriqLegacyTask');
const { tenantId: robotriqTenantId } = require('../middleware/robotriqStaff');

async function hasShiftTask(user, employeeId, throughDate) {
    const scope = { tenantId: user.tenantId };
    const dates = throughDate ? { $or: [{ dueDate: null }, { dueDate: { $lte: throughDate } }] } : {};
    if (await Task.exists({ ...scope, employeeId, status: { $in: ['Pending', 'In Progress'] }, ...dates })) return true;
    // Assigned project checklists also appear as tasks in My Tasks.
    if (await WebDevProject.exists({ ...scope, assignedDeveloper: employeeId,
        checklist: { $elemMatch: { status: { $ne: 'Completed' } } } })) return true;
    if (await SEOProject.exists({ ...scope, assignedSpecialist: employeeId,
        checklist: { $elemMatch: { isCompleted: { $ne: true } } } })) return true;
    if (user.tenantId !== robotriqTenantId) return false;
    const legacyDates = throughDate ? { $or: [{ dueDate: null }, { dueDate: '' },
        { dueDate: { $lte: throughDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) } }] } : {};
    return Boolean(await LegacyTask.exists({ ...scope, ownerType: 'staff', currentOwnerId: user.userId,
        status: { $in: ['Pending', 'In Progress'] }, ...legacyDates }));
}

module.exports = { hasShiftTask };
