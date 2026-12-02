const express = require('express');
const Lead = require('../models/Lead');
const User = require('../models/User');
const { TrainingLead } = require('../models/RobotriqTrainingHistory');
const { SalesLead, DirectEnquiry } = require('../models/RobotriqEnquiry');
const { tenantId: robotriqId } = require('../middleware/robotriqStaff');
const router = express.Router();
const skiteId = '6af2c94a9d29730751ed2d01';

router.use(async (req, res, next) => {
    const { tenantId, userId, role } = req.user;
    if (role !== 'Admin' || ![skiteId, robotriqId].includes(tenantId) ||
        !await User.exists({ _id: userId, tenantId, role: 'Admin', isActive: true })) {
        return res.status(403).json({ message: 'Lead history requires an active workspace admin.' });
    }
    next();
});

router.use((req, res, next) => {
    const models = { leads: Lead, ...(req.user.tenantId === robotriqId && {
        training: TrainingLead, sales: SalesLead, enquiries: DirectEnquiry
    }) };
    const kind = req.query.kind || 'leads';
    req.historyModel = typeof kind === 'string' && Object.hasOwn(models, kind) ? models[kind] : null;
    if (!req.historyModel) return res.status(400).json({ message: 'Choose a valid lead type.' });
    next();
});

router.get('/', async (req, res) => {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return res.sendStatus(400);
    const scope = { tenantId: req.user.tenantId };
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (search) {
        const escaped = Array.from(search, char => '^$.*+?()[]{}|\\'.includes(char) ? '\\' + char : char).join('');
        scope.$or = ['customerName', 'name', 'companyName', 'company', 'leadId', 'codeNo', 'enquiryId', 'mobileNumber', 'mobile', 'phone']
            .map(field => ({ [field]: { $regex: escaped, $options: 'i' } }));
    }
    const [leads, total] = await Promise.all([
        req.historyModel.find(scope).select('leadId codeNo enquiryId customerName name companyName company mobileNumber mobile phone leadStatus leadStage callStatus status createdAt archivedAt')
            .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 30).limit(30).lean(),
        req.historyModel.countDocuments(scope)
    ]);
    res.json({ leads, total, page, pages: Math.max(1, Math.ceil(total / 30)) });
});

router.get('/:id', async (req, res) => {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.sendStatus(404);
    const lead = await req.historyModel.findOne({ _id: req.params.id, tenantId: req.user.tenantId })
        .select('+pipelineHistory').lean();
    if (!lead) return res.status(404).json({ message: 'Lead not found.' });
    const ownerId = lead.assignedSalesperson || lead.assignedEmployee;
    if (ownerId) {
        const owner = await User.findOne({ _id: ownerId, tenantId: req.user.tenantId }).select('name email').lean();
        if (owner) lead.assignedTo = owner.name + (owner.email ? ' · ' + owner.email : '');
    }
    res.json(lead);
});

module.exports = router;
