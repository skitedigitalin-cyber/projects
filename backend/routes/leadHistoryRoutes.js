const express = require('express');
const Lead = require('../models/Lead');
const User = require('../models/User');
const { TrainingLead } = require('../models/RobotriqTrainingHistory');
const { SalesLead, DirectEnquiry } = require('../models/RobotriqEnquiry');
const { tenantId: robotriqId } = require('../middleware/robotriqStaff');
const { stages, transitions, dayMs, indiaDay, parseDay, historyEvents, reportRow, channelFor, csvCell } = require('../utils/leadHistoryReport');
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
    if (req.query.from !== undefined || req.query.to !== undefined) {
        const from = parseDay(req.query.from);
        const to = parseDay(req.query.to);
        if (!Number.isFinite(from) || !Number.isFinite(to) || from > to ||
            ['channel', 'service'].some(key => req.query[key] !== undefined && typeof req.query[key] !== 'string')) {
            return res.status(400).json({ message: 'Choose a valid start and end date in order.' });
        }
        const end = to + dayMs;
        const isCsv = req.query.format === 'csv';
        const limit = 8;
        const range = { $gte: new Date(from), $lt: new Date(end) };
        scope.$and = [{ $or: [
            { createdAt: range }, { convertedAt: range },
            { 'pipelineHistory.at': range }, { 'callHistory.date': range },
            { 'callHistory.date': { $gte: new Date(from).toISOString(), $lt: new Date(end).toISOString() } }
        ] }];
        const leads = [];
        let total = 0;
        const counts = Object.fromEntries(stages.map(stage => [stage, 0]));
        const addedDays = {};
        const averages = transitions.map(() => ({ sum: 0, count: 0 }));
        const channels = new Set();
        const services = new Set();
        const csvDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata' });
        const csv = [['Lead code', 'Name', 'Company', 'Channel', 'Service', ...stages.map(stage => stage + ' (IST)')].map(csvCell).join(',')];
        const fields = 'leadId codeNo enquiryId customerName name companyName company leadSource source reference serviceType productServiceInterested course type createdAt convertedAt archivedAt callHistory pipelineHistory';
        const candidates = req.historyModel.find(scope).select(fields).sort({ createdAt: -1, _id: -1 }).lean().cursor();
        for await (const lead of candidates) {
            const row = reportRow(lead, from, end);
            if (!row) continue;
            const channel = channelFor(lead);
            const service = (lead.serviceType || lead.productServiceInterested || lead.course || lead.type || '').trim();
            if (channel) channels.add(channel);
            if (service) services.add(service);
            if ((req.query.channel && channel !== req.query.channel) || (req.query.service && service !== req.query.service)) continue;
            const { dates, durations } = row;
            const summary = {
                _id: lead._id, name: lead.customerName || lead.name, code: lead.leadId || lead.codeNo || lead.enquiryId,
                company: lead.companyName || lead.company, channel, service, archived: Boolean(lead.archivedAt), dates
            };
            if (isCsv) {
                csv.push([summary.code, summary.name, summary.company, channel, service,
                    ...stages.map(stage => dates[stage] && csvDate.format(new Date(dates[stage])))].map(csvCell).join(','));
            } else {
                if (total >= (page - 1) * limit && leads.length < limit) leads.push({ ...summary, callbacks: row.callbacks });
                for (const stage of stages) if (dates[stage] && +new Date(dates[stage]) >= from && +new Date(dates[stage]) < end) counts[stage]++;
                if (dates.Added && +new Date(dates.Added) >= from && +new Date(dates.Added) < end) {
                    const day = indiaDay.format(new Date(dates.Added));
                    addedDays[day] = (addedDays[day] || 0) + 1;
                }
                durations.forEach((duration, index) => {
                    if (duration === null) return;
                    averages[index].sum += duration;
                    averages[index].count++;
                });
            }
            total++;
        }
        if (isCsv) {
            return res.attachment(`lead-history-${req.query.from}-${req.query.to}.csv`).type('text/csv').send('\uFEFF' + csv.join('\r\n'));
        }
        return res.json({
            leads, total, page, pageSize: limit, pages: Math.max(1, Math.ceil(total / limit)), counts, addedDays,
            averages: averages.map(({ sum, count }) => count ? sum / count : null),
            channels: [...channels].sort(), services: [...services].sort()
        });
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
    res.json({ ...lead, historyEvents: historyEvents(lead) });
});

module.exports = router;
