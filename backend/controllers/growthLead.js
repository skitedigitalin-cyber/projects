const { createHash } = require('node:crypto');
const Lead = require('../models/Lead');
const Tenant = require('../models/Tenant');
const { changes, stageFields } = require('../utils/leadHistory');

const tenantId = '6af2c94a9d29730751ed2d01';
const services = ['Digital Marketing', 'Web Development', 'SEO', 'Personal Branding', 'Paid Campaigns', 'Video Editing'];
const fields = ['name', 'company', 'phone', 'email', 'city', 'industry', 'role', 'years',
    'revenue', 'budget', 'goal', 'website_type', 'challenges'];
const required = ['name', 'company', 'city', 'years', 'revenue'];

function parseForm(body) {
    if (!body || body.fax) return null;
    // Older cached forms still submit service selections.
    const legacy = body.services ?? [];
    if (!Array.isArray(legacy) || legacy.length > services.length ||
        legacy.some(value => !services.includes(value))) return null;
    const form = {};
    for (const key of fields) {
        const value = body[key] ?? '';
        if (typeof value !== 'string' || value.length > (['goal', 'challenges'].includes(key) ? 3000 : 254)) return null;
        form[key] = value.trim();
    }
    if (required.some(key => !form[key]) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) ||
        !/^[+\d ().-]{10,32}$/.test(form.phone) || !/^\d{10,15}$/.test(form.phone.replace(/\D/g, '')) ||
        !['Static', 'Dynamic', 'E-commerce'].includes(form.website_type)) return null;
    if (!form.challenges) delete form.challenges;
    form.services = services.filter(value => legacy.includes(value));
    return form;
}

// Bound anonymous traffic per server process, including behind a shared proxy.
const attempts = new Map();
let minute;
function limited(ip) {
    const now = Math.floor(Date.now() / 60000);
    if (minute !== now) {
        attempts.clear();
        minute = now;
    }
    if (attempts.size >= 1000) return true;
    const count = (attempts.get(ip) || 0) + 1;
    attempts.set(ip, count);
    return count > 30;
}

module.exports = async function growthLead(req, res) {
    const origin = req.get('origin');
    const local = process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (origin !== 'https://form.skitedigital.in' && !local) return res.sendStatus(403);
    if (limited(req.ip)) return res.sendStatus(429);
    const form = parseForm(req.body);
    if (!form) return res.sendStatus(400);

    // Identical submissions on the same India calendar day share Mongo's unique _id.
    const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const id = createHash('sha256').update(JSON.stringify([tenantId, date, form])).digest('hex').slice(0, 24);
    try {
        const tenant = await Tenant.findById(tenantId);
        if (!tenant?.isActive || !tenant.activeModules.includes('sales') ||
            !['active', 'trial'].includes(tenant.status) || !(tenant.validUntil > new Date())) {
            return res.sendStatus(503);
        }
        if (tenant.status === 'trial' && await Lead.countDocuments({ tenantId }) >= (tenant.maxLeads || 50)) {
            return res.sendStatus(403);
        }
        const lead = new Lead({
            _id: id, tenantId, leadId: 'LD-' + id.slice(-10).toUpperCase(), date,
            leadSource: 'Growth Leads', customerName: form.name, companyName: form.company,
            mobileNumber: form.phone, email: form.email, location: form.city, industry: form.industry,
            serviceType: form.services[0],
            productServiceInterested: form.services.join(', ') || undefined,
            growthForm: {
                role: form.role, years: form.years, revenue: form.revenue, budget: form.budget,
                challenges: form.challenges, services: form.services.length ? form.services : undefined,
                websiteType: form.website_type, goal: form.goal
            }
        });
        lead.pipelineHistory = changes({}, lead.toObject(), stageFields, lead.createdAt);
        await lead.save();
        return res.sendStatus(201);
    } catch (error) {
        if (error.code === 11000 && String(error.keyValue?._id) === id) return res.sendStatus(200);
        console.error('Growth form save failed', error.name, error.code);
        return res.sendStatus(503);
    }
};
