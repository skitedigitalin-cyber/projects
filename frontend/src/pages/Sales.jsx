import LeadExportButtons from '../components/LeadExportButtons';
import '../components/RobotriqWorkspace.css';
import { getWorkspaceBrand } from '../utils/workspaceBrand';
import { getLeadCallbackProgress } from '../utils/callbackProgress';
import RobotriqEnquiries from '../components/RobotriqEnquiries';
import RobotriqReminders from '../components/RobotriqReminders';
import { lazy, Suspense, useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { Plus, Pencil, Trash2, Target, ArrowLeft, Megaphone, Globe, Monitor, Users, PhoneOutgoing, Bell, ChevronLeft, ChevronRight, Briefcase, Award, Zap, Cpu } from 'lucide-react';
import LeadDetailsModal from '../components/LeadDetailsModal';
import FitsModal from '../components/FitsModal';
import MqlSqlDashboard from '../components/MqlSqlDashboard';
import { calculateFitsScore } from '../utils/fitsScore';
import ProposalConfigTab from '../components/ProposalConfigTab';
import SalesActivityLog from '../components/SalesActivityLog';
import SalesLeadList from '../components/SalesLeadList';
import SalesChannelOverview, { SalesChannelMetrics } from '../components/SalesChannelOverview';
import { leadReminder, reminderGroup } from '../utils/salesPipeline';
import SalesTargetSettings from '../components/SalesTargetSettings';
import { compactRupees } from '../components/DashboardNumbers';
import SalesDateRange from '../components/SalesDateRange';
import { indiaDay } from '../utils/salesDates';

const LEAD_SOURCES = ['Meta Leads', 'Cold Leads'];
const SKITE_SOURCES = [...LEAD_SOURCES, 'Growth Leads'];

const MASTER_SERVICES = [
    'Web Development',
    'SEO',
    'Paid Campaigns',
    'Personal Branding',
    'Full Digital Marketing'
];

const SOURCE_CONFIG = {
    'Growth Leads': { icon: <Globe size={24} /> },
    'Cold Leads': { icon: <PhoneOutgoing size={24} />, color: 'bg-amber-500', lightBg: 'bg-amber-50', textColor: 'text-amber-600', borderColor: 'border-amber-200' },
    'Meta Leads': { icon: <Megaphone size={24} />,     color: 'bg-[#ff6a3d]',  lightBg: 'bg-[#f0f0ee]',  textColor: 'text-[#3f3f3f]',  borderColor: 'border-[#e6e6e3]' },
    // Fallback aliases
    'Cold':       { icon: <PhoneOutgoing size={24} />, color: 'bg-amber-500', lightBg: 'bg-amber-50', textColor: 'text-amber-600', borderColor: 'border-amber-200' },
    'Meta':       { icon: <Megaphone size={24} />,     color: 'bg-[#ff6a3d]',  lightBg: 'bg-[#f0f0ee]',  textColor: 'text-[#3f3f3f]',  borderColor: 'border-[#e6e6e3]' },
    'Meta Ads':   { icon: <Megaphone size={24} />,     color: 'bg-[#ff6a3d]',  lightBg: 'bg-[#f0f0ee]',  textColor: 'text-[#3f3f3f]',  borderColor: 'border-[#e6e6e3]' },
    'Cold Call':  { icon: <PhoneOutgoing size={24} />, color: 'bg-amber-500', lightBg: 'bg-amber-50', textColor: 'text-amber-600', borderColor: 'border-amber-200' },
};

const SERVICE_CONFIG = {
    // Digital Marketing (Skite)
    'Paid Campaigns': {
        icon: <Megaphone size={24} />,
        description: 'Facebook & Instagram lead generation campaigns'
    },
    'Personal Branding': {
        icon: <Users size={24} />,
        description: 'Executive, founder & creator personal branding inquiries'
    },
    'Web Development': {
        icon: <Globe size={24} />,
        description: 'Websites, web applications, landing pages & digital redesigns'
    },
    'SEO': {
        icon: <Target size={24} />,
        description: 'Search engine optimization & organic traffic growth retainers'
    },
    'Full Digital Marketing': {
        icon: <Monitor size={24} />,
        description: 'Full-suite 360° integrated marketing packages'
    },

    // Industrial Automation (Robotriq)
    'DELTA INDUSTRIAL AUTOMATION': {
        icon: <Zap size={24} />,
        description: 'Delta PLC, DVP/AS Series, HMI, SCADA & VFD drive systems'
    },
    'SIEMENS INDUSTRIAL AUTOMATION': {
        icon: <Cpu size={24} />,
        description: 'Siemens S7-1200/1500, TIA Portal v18 & WinCC automation'
    },
    'ABB PROCESS AUTOMATION': {
        icon: <Target size={24} />,
        description: 'ABB Freelance DCS, 800xA distributed control & robotics'
    },
    'SCHNEIDER ELECTRIC INDUSTRIAL AUTOMATION': {
        icon: <Globe size={24} />,
        description: 'Schneider Modicon M340/M580, EcoStruxure & Citect SCADA'
    },
    'INDUSTRIAL AUTOMATION 4.0': {
        icon: <Award size={24} />,
        description: 'Industry 4.0, smart factory, IIoT architecture & telemetry'
    },
    'MITSUBISHI ELECTRIC FACTORY AUTOMATION': {
        icon: <Monitor size={24} />,
        description: 'Mitsubishi FX5U/Q-series, GX Works3 & GOT2000 HMI'
    },
    'ALLEN BRADLEY - ROCKWELL AUTOMATION': {
        icon: <Briefcase size={24} />,
        description: 'Rockwell Studio 5000, ControlLogix & FactoryTalk View'
    }
};

const ROBOTRIQ_LEVELS = [
    'Beginner',
    'Intermediate',
    'Advance',
    'Master',
    'Certified Process Automation'
];

const getLeadLevel = (lead) => {
    if (lead?.level && lead.level !== '-') return lead.level;
    const raw = (lead?.serviceType || lead?.productServiceInterested || lead?.course || '').trim();
    if (!raw) return 'Beginner';
    const level = ROBOTRIQ_LEVELS.find(value => value.toLowerCase() === raw.toLowerCase());
    if (level) return level;
    const count = raw.split(',').map(c => c.trim()).filter(Boolean).length;
    if (count === 1) return 'Beginner';
    if (count === 2) return 'Intermediate';
    if (count === 3) return 'Advance';
    if (count === 4) return 'Master';
    if (count >= 5) return 'Certified Process Automation';
    return 'Beginner';
};

const LEVEL_CONFIG = {
    'Beginner': {
        icon: <Award size={24} />,
        description: 'Single automation course specialization (1 Course)'
    },
    'Intermediate': {
        icon: <Cpu size={24} />,
        description: 'Dual automation multi-platform package (2 Courses)'
    },
    'Advance': {
        icon: <Zap size={24} />,
        description: 'Triple automation comprehensive track (3 Courses)'
    },
    'Master': {
        icon: <Briefcase size={24} />,
        description: 'Quad-system automation engineering track (4 Courses)'
    },
    'Certified Process Automation': {
        icon: <Target size={24} />,
        description: 'Complete process automation master certification (5+ Courses)'
    }
};

const getServiceConfig = (name) => {
    return LEVEL_CONFIG[name] || SERVICE_CONFIG[name] || {
        icon: <Briefcase size={24} />,
        description: 'Specialized client inquiries and custom requirements'
    };
};

const normalizeLeadStage = lead => {
    if (['New', 'Lead', 'Contacted', 'Not', undefined, null].includes(lead.leadStatus)) {
        const status = { Qualified: 'Qualified', Appointment: 'Appointment', Convert: 'Converted', Converted: 'Converted' }[lead.leadStage];
        if (status && lead.callStatus !== 'Rejected') return { ...lead, leadStatus: status };
    }
    return lead;
};

const RobotriqTrainingLeads = lazy(() => import('../components/RobotriqTrainingLeads'));

export default function Sales() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const workspaceBrand = getWorkspaceBrand(user);
    const isRobotriq = workspaceBrand === 'robotriq';
    const canManageRobotriqSales = isRobotriq && ['Admin', 'Sales'].includes(user?.role);

    const [params, setParams] = useSearchParams();
    const requestedTab = params.get('view');
    const robotriqTabs = [
        ['training-leads', 'Training Leads Hub', true],
        ['direct-enquiries', 'Robotriq Enquiries', true],
        ['robotriq-reminders', 'Lead Reminders']
    ];
    const availableRobotriqTabs = canManageRobotriqSales
        ? robotriqTabs.filter(([, , adminOnly]) => !adminOnly || user.role === 'Admin') : [];
    const robotriqTitle = availableRobotriqTabs.find(([id]) => id === requestedTab)?.[1];
    const activeTab = robotriqTitle || ['dashboard', 'leads', 'targets', 'list'].includes(requestedTab) ? requestedTab : 'leads';
    const setActiveTab = view => setParams(view === 'leads' ? {} : { view });
    const [leads, setLeads] = useState([]);
    const [leadStatus, setLeadStatus] = useState('loading');
    const sources = workspaceBrand === 'skite' ? SKITE_SOURCES : LEAD_SOURCES;
    const selectedSource = sources.includes(params.get('channel')) ? params.get('channel') : null;
    const isGrowth = selectedSource === 'Growth Leads';
    const growthTable = isGrowth && params.get('list') === 'all';
    const selectedService = isGrowth ? 'All' : selectedSource ? params.get('service') : null;
    const channelList = selectedSource && !isGrowth ? params.get('list') : null;
    const openChannel = channel => {
        setPipelineTab('Leads');
        setSearchTerm('');
        setParams(channel ? { channel } : {});
    };
    const switchGrowthView = table => {
        const next = new URLSearchParams(params);
        next.delete('service');
        if (table) next.set('list', 'all');
        else next.delete('list');
        setParams(next);
    };
    const setSelectedService = service => {
        setPipelineTab('Leads');
        setSearchTerm('');
        setParams(service ? { channel: selectedSource, service } : { channel: selectedSource });
    };
    const [pipelineTab, setPipelineTab] = useState('Leads');
    const [searchTerm, setSearchTerm] = useState('');
    const from = params.get('from') || '';
    const to = params.get('to') || '';
    const requestedLead = params.get('lead');
    const [linkedLeadMissing, setLinkedLeadMissing] = useState(false);
    const updateCreationRange = range => {
        setParams(current => {
            const next = new URLSearchParams(current);
            for (const key of ['from', 'to']) {
                if (range[key]) next.set(key, range[key]);
                else next.delete(key);
            }
            return next;
        }, { replace: true });
    };

    const dashboardMode = (params.get('view') || '').toLowerCase(); // 'mql' | 'sql' | ''
    const isDashboardView = Boolean(selectedSource && selectedService && (dashboardMode === 'mql' || dashboardMode === 'sql'));

    const setDashboardMode = view => {
        setParams(current => {
            const next = new URLSearchParams(current);
            if (view) next.set('view', view);
            else next.delete('view');
            return next;
        });
    };

    // Pagination (15 records per page)
    const PAGE_SIZE = 15;
    const [gridPage, setGridPage] = useState(1);
    const [kanbanPages, setKanbanPages] = useState({
        'New': 1,
        'Qualified': 1,
        'Called': 1,
        'Contacted': 1,
        'Not Attend': 1,
        'Rejected': 1,
        'Waiting List': 1
    });

    // Reset pagination when source, service, search, or tab changes
    useEffect(() => {
        setGridPage(1);
        setKanbanPages({
            'New': 1,
            'Qualified': 1,
            'Called': 1,
            'Contacted': 1,
            'Not Attend': 1,
            'Rejected': 1,
            'Waiting List': 1
        });
    }, [selectedSource, selectedService, searchTerm, pipelineTab, from, to]);

    // Modals
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isFitsModalOpen, setIsFitsModalOpen] = useState(false);
    const [fitsLead, setFitsLead] = useState(null);
    const [selectedLead, setSelectedLead] = useState(null);
    const [draftCallStatus, setDraftCallStatus] = useState(null);

    const openFitsModal = (lead) => {
        setFitsLead(lead);
        setIsFitsModalOpen(true);
    };

    // Form
    async function fetchLeads() {
        try {
            const res = await axios.get('http://localhost:5000/api/leads');
            setLeads(Array.isArray(res.data) ? res.data.map(normalizeLeadStage) : []);
            setLeadStatus('ready');
        } catch (error) {
            setLeadStatus('error');
            console.error("Error fetching leads:", error);
        }
    }
    useEffect(() => { fetchLeads(); }, []);

    useEffect(() => {
        if (!requestedLead || leadStatus !== 'ready') return;
        const match = leads.find(lead => lead._id === requestedLead);
        setLinkedLeadMissing(!match);
        if (match) {
            const tab = { Qualified: 'Qualified', Appointment: 'Appointment', Converted: 'Convert' }[match.leadStatus];
            setPipelineTab(tab || ((match.rejectedFromStage || '').trim().toLowerCase() === 'qualified' ? 'Qualified' : 'Leads'));
            setDraftCallStatus(null);
            setSelectedLead(match);
            setIsViewModalOpen(true);
        }
        const next = new URLSearchParams(params);
        next.delete('lead');
        setParams(next, { replace: true });
    }, [requestedLead, leadStatus, leads, params, setParams]);

    const handleDeleteLead = async () => {
        try {
            await axios.delete(`http://localhost:5000/api/leads/${selectedLead._id}`);
            setIsDeleteModalOpen(false);
            setSelectedLead(null);
            fetchLeads();
        } catch (error) { console.error("Error deleting lead:", error); }
    };

    const handleQuickQualify = async (lead) => {
        try {
            const res = await axios.put(`http://localhost:5000/api/leads/${lead._id}`, {
                leadStatus: 'Qualified',
                leadStage: 'Qualified',
                qualifiedAlertDate: new Date().toISOString().split('T')[0],
                qualifiedNotes: 'Qualified from MQL Dashboard'
            }, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            setLeads(prev => prev.map(l => l._id === lead._id ? normalizeLeadStage(res.data) : l));
        } catch (err) {
            console.error('Error qualifying lead:', err);
            alert('Failed to qualify lead.');
        }
    };

    const handleQuickRevertToLead = async (lead) => {
        try {
            const res = await axios.put(`http://localhost:5000/api/leads/${lead._id}`, {
                leadStatus: 'New',
                leadStage: 'Lead',
                callStatus: 'Called',
                qualifiedAlertDate: '',
                qualifiedAlertTime: '',
                qualifiedNotes: '',
                qualifiedDetails: ''
            }, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
            });
            setLeads(prev => prev.map(l => l._id === lead._id ? normalizeLeadStage(res.data) : l));
        } catch (err) {
            console.error('Error reverting lead:', err);
            alert('Failed to revert lead.');
        }
    };

    const handleDragStart = (e, leadId) => {
        e.dataTransfer.setData('leadId', leadId);
    };

    const handleDrop = async (e, targetStage) => {
        e.preventDefault();
        const leadId = e.dataTransfer.getData('leadId');
        if (!leadId) return;

        const originalLead = leads.find(l => l._id === leadId);
        if (!originalLead || ['Appointment', 'Converted'].includes(originalLead.leadStatus)) return;

        let newCallStatus = targetStage;
        if (targetStage === 'New') {
            newCallStatus = 'Lead';
        } else if (targetStage === 'Qualified') {
            newCallStatus = 'Qualified';
        } else if (targetStage === 'Called') {
            newCallStatus = 'Called';
        } else if (targetStage === 'Contacted') {
            const { nextAllowed } = getLeadCallbackProgress(originalLead);
            newCallStatus = `Callback (${nextAllowed})`;
        } else if (targetStage === 'Not Attend') {
            newCallStatus = 'Not Attend';
        } else if (targetStage === 'Rejected') {
            newCallStatus = 'Rejected';
        } else if (targetStage === 'Waiting List') {
            newCallStatus = 'Waiting List';
        }

        // We DO NOT save to the backend yet! 
        // We just open the modal with the pre-filled target status.
        // If they click 'Save' in the modal, it will save. If they click 'Close', nothing happens.
        setDraftCallStatus(newCallStatus);
        setSelectedLead(originalLead);
        setIsViewModalOpen(true);
    };

    const handleDragOver = (e) => {
        e.preventDefault(); // Required to allow dropping
    };

    const openViewModal = (lead) => { setDraftCallStatus(null); setSelectedLead(lead); setIsViewModalOpen(true); };
    const openEditModal = (lead) => {
        setIsViewModalOpen(false); // Close view modal if it was open
        navigate(`/sales/lead/edit/${lead._id}`, { state: { salesSearch: params.toString() } });
    };
    const openDeleteModal = (lead) => { setSelectedLead(lead); setIsDeleteModalOpen(true); };
    const openAddWithSource = (source, service) => { 
        navigate('/sales/lead/add', {
            state: {
                leadSource: source === 'All' ? 'Meta Leads' : (source || 'Meta Leads'),
                serviceType: service && service !== 'All' ? service : undefined,
                salesSearch: params.toString()
            }
        }); 
    };

    // --- Filtered Leads & Dynamic Services ---
    const getLeadsBySource = useCallback(source => leads.filter(l => {
        if (source === 'Cold Leads' || source === 'Cold') {
            return l.leadSource === 'Cold Leads' || l.leadSource === 'Cold' || l.leadSource === 'Cold Call';
        }
        if (source === 'Meta Leads' || source === 'Meta') {
            return l.leadSource === 'Meta Leads' || l.leadSource === 'Meta' || l.leadSource === 'Meta Ads';
        }
        return l.leadSource === source;
    }), [leads]);

    // Available services for the currently selected source
    const availableServices = useMemo(() => {
        if (!selectedSource || isGrowth) return [];
        const sourceLeads = getLeadsBySource(selectedSource);
        
        const map = {};

        if (isRobotriq) {
            // Pre-initialize the 5 Levels for Robotriq
            ROBOTRIQ_LEVELS.forEach(lvl => {
                map[lvl] = {
                    name: lvl,
                    count: 0,
                    totalValue: 0,
                    alerts: 0,
                    statuses: { New: 0, Contacted: 0, Qualified: 0, Appointment: 0, Converted: 0, Lost: 0 }
                };
            });

            sourceLeads.forEach(l => {
                const lvl = getLeadLevel(l);
                if (!map[lvl]) {
                    map[lvl] = {
                        name: lvl,
                        count: 0,
                        totalValue: 0,
                        alerts: 0,
                        statuses: { New: 0, Contacted: 0, Qualified: 0, Appointment: 0, Converted: 0, Lost: 0 }
                    };
                }
                map[lvl].count++;
                map[lvl].totalValue += (Number(l.leadValue) || 0);
                if (l.leadStatus && map[lvl].statuses[l.leadStatus] !== undefined) {
                    map[lvl].statuses[l.leadStatus]++;
                }
                const aDate = l.appointmentAlertDate || l.qualifiedAlertDate || l.callbackAlertDate;
                const aTime = l.appointmentAlertTime || l.qualifiedAlertTime || l.callbackAlertTime || '00:00';
                if (aDate && l.leadStatus !== 'Converted' && l.leadStatus !== 'Lost') {
                    const dt = new Date(`${aDate}T${aTime}`);
                    if (dt <= new Date()) map[lvl].alerts++;
                }
            });

            // Return strictly in standard level order: Beginner, Intermediate, Advance, Master, Certified Process Automation
            return ROBOTRIQ_LEVELS.map(lvl => map[lvl]);
        }

        // For other tenants (Skite Digital)
        MASTER_SERVICES.forEach(s => {
            map[s] = {
                name: s,
                count: 0,
                totalValue: 0,
                alerts: 0,
                statuses: { New: 0, Contacted: 0, Qualified: 0, Appointment: 0, Converted: 0, Lost: 0 }
            };
        });

        sourceLeads.forEach(l => {
            const raw = (l.serviceType || l.productServiceInterested || '').trim();
            const matchedMaster = MASTER_SERVICES.find(m => m.toLowerCase() === raw.toLowerCase());
            const s = matchedMaster || (raw ? raw : 'Web Development');

            if (!map[s]) {
                map[s] = {
                    name: s,
                    count: 0,
                    totalValue: 0,
                    alerts: 0,
                    statuses: { New: 0, Contacted: 0, Qualified: 0, Appointment: 0, Converted: 0, Lost: 0 }
                };
            }
            map[s].count++;
            map[s].totalValue += (Number(l.leadValue) || 0);
            if (l.leadStatus && map[s].statuses[l.leadStatus] !== undefined) {
                map[s].statuses[l.leadStatus]++;
            }
            const due = leadReminder(l);
            if (due && due <= new Date()) map[s].alerts++;
        });

        return Object.values(map).sort((a, b) => {
            // Put services with leads first (descending count)
            if (b.count !== a.count) return b.count - a.count;
            // For ties (e.g. services with 0 leads), preserve master services order
            const aIdx = MASTER_SERVICES.indexOf(a.name);
            const bIdx = MASTER_SERVICES.indexOf(b.name);
            if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
            if (aIdx !== -1) return -1;
            if (bIdx !== -1) return 1;
            return a.name.localeCompare(b.name);
        });
    }, [getLeadsBySource, selectedSource, isRobotriq, isGrowth]);

    const channelLeads = selectedSource ? getLeadsBySource(selectedSource) : [];
    // Exports include every stage and page, independently of transient view filters.
    const exportScopeLeads = channelLeads.filter(lead => {
        if (!selectedService || selectedService === 'All') return true;
        const service = isRobotriq ? getLeadLevel(lead)
            : ((lead.serviceType || lead.productServiceInterested || '').trim() || 'Web Development');
        return service.toLowerCase() === selectedService.trim().toLowerCase();
    });
    const totalSourceLeadsCount = channelLeads.length;
    const filteredSourceLeads = channelLeads.filter(l => {
            let matchesService = true;
            if (selectedService && selectedService !== 'All') {
                if (isRobotriq) {
                    const leadLevel = getLeadLevel(l);
                    matchesService = leadLevel.toLowerCase() === selectedService.trim().toLowerCase();
                } else {
                    const leadService = ((l.serviceType || l.productServiceInterested || '').trim() || 'Web Development').toLowerCase();
                    matchesService = leadService === selectedService.trim().toLowerCase();
                }
            }

            const term = searchTerm.toLowerCase();
            const matchesSearch = !searchTerm || (
                (l.customerName || '').toLowerCase().includes(term) ||
                (l.companyName || '').toLowerCase().includes(term) ||
                (l.email || '').toLowerCase().includes(term) ||
                (l.growthForm?.challenges || '').toLowerCase().includes(term) ||
                (l.mobileNumber || '').includes(term) ||
                (l.leadId || '').toLowerCase().includes(term) ||
                (l.location || '').toLowerCase().includes(term) ||
                (l.serviceType || '').toLowerCase().includes(term) ||
                (l.productServiceInterested || '').toLowerCase().includes(term)
            );

            const created = selectedService && (from || to) ? indiaDay(l.createdAt) : null;
            const matchesDate = created === null || (created && (!from || created >= from) && (!to || created <= to));
            return matchesService && matchesSearch && matchesDate;
        });

    const mqlLeadsCount = useMemo(() => {
        return filteredSourceLeads.filter(l => {
            const cs = (l.callStatus || '').toLowerCase();
            return cs.includes('callback') || (l.leadStatus === 'Contacted' && cs.startsWith('callback'));
        }).length;
    }, [filteredSourceLeads]);

    const sqlLeadsCount = useMemo(() => {
        return filteredSourceLeads.filter(l => l.leadStatus === 'Qualified').length;
    }, [filteredSourceLeads]);

    // --- KPI ---

    // --- FORM MODAL ---
    const openValue = leads.reduce((value, lead) => ['Converted', 'Lost'].includes(lead.leadStatus)
        ? value : value + (Number(lead.leadValue) || 0), 0);

    // Only apply full-width layout to the specific Pipeline Kanban board page
    const isPipelineView = activeTab === 'leads' && Boolean(selectedSource) && Boolean(selectedService);

    return (
        <Layout workspace compactTools salesWide={isPipelineView}>
            <style dangerouslySetInnerHTML={{__html: `
                @keyframes fadeUp {
                    from { opacity: 0; transform: translateY(40px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .animate-fade-up {
                    animation: fadeUp 1.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                    opacity: 0;
                }
                .delay-100 { animation-delay: 100ms; }
                .delay-200 { animation-delay: 200ms; }
                .delay-300 { animation-delay: 300ms; }
                
                @keyframes shimmer {
                    100% { transform: translateX(100%); }
                }
                .animate-shimmer {
                    position: relative;
                    overflow: hidden;
                }
                .animate-shimmer::after {
                    content: '';
                    position: absolute;
                    top: 0; left: 0; right: 0; bottom: 0;
                    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.08), transparent);
                    transform: translateX(-100%);
                    animation: shimmer 2.5s infinite;
                }
            `}} />
            
            {!isPipelineView && <header className={isRobotriq ? "sales-page-heading robotriq-sales-views" : "sales-page-heading"}>
                <div>
                    <p>Sales &amp; Leads</p>
                    <h1>{robotriqTitle || (activeTab === 'targets' ? 'Sales targets' : leadStatus === 'loading' ? 'Loading leads…' : `${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}`)}
                        {!robotriqTitle && activeTab !== 'targets' && leadStatus === 'ready' && <span> · {compactRupees(openValue)} open</span>}
                    </h1>
                </div>
                <div className="sales-page-actions">
                    <nav aria-label="Sales views">
                        {[['dashboard', 'Dashboard'], ['leads', 'Leads'], ['targets', 'Targets'],
                            ...availableRobotriqTabs].map(([id, label]) => (
                            <button type="button" key={id} aria-current={activeTab === id || (id === 'leads' && activeTab === 'list') ? 'page' : undefined}
                                onClick={() => setActiveTab(id)}>{label}</button>
                        ))}
                    </nav>
                    {!robotriqTitle && !selectedSource && <button type="button" onClick={() => navigate('/sales/lead/add')}><Plus size={15} /> Add lead</button>}
                </div>
            </header>}
            {linkedLeadMissing && <p role="status">This lead is no longer available. <button onClick={() => setLinkedLeadMissing(false)}>Dismiss</button></p>}

            {activeTab === 'direct-enquiries' && <RobotriqEnquiries key="direct-enquiries" mode="direct" canDelete />}
            {activeTab === 'robotriq-reminders' && <RobotriqReminders canDelete={user.role === 'Admin'} />}
            {activeTab === 'training-leads' && <Suspense fallback={<p role="status">Loading training leads…</p>}><RobotriqTrainingLeads admin /></Suspense>}
            {activeTab === 'list' && <SalesLeadList leads={leads} loading={leadStatus === 'loading'} failed={leadStatus === 'error'}
                onView={openViewModal} onBrowseSources={() => setActiveTab('leads')} />}

            {/* ======== DASHBOARD TAB ======== */}
            {activeTab === 'dashboard' && (
                <div>
                    {/* ======== DAILY CLIENT ACTIONS & STATUS LOG (WITH 2 DATE FILTERS & PAGINATION) ======== */}
                    <SalesActivityLog 
                        leads={leads} 
                        onViewLead={openViewModal}
                    />
                </div>
            )}

            {/* ======== LEAD MANAGEMENT TAB ======== */}
            {activeTab === 'leads' && !selectedSource && (
                <section className={sources === SKITE_SOURCES ? 'mx-auto max-w-5xl py-8' : 'mx-auto max-w-3xl py-8'}>
                    <h2 className="mb-6 text-2xl font-bold">Choose your channel</h2>
                    <div className={sources === SKITE_SOURCES ? 'grid gap-4 md:grid-cols-3' : 'grid gap-4 sm:grid-cols-2'}>
                        {sources.map(source => (
                            <button key={source} type="button" onClick={() => openChannel(source)}
                                className="rounded-2xl border border-[#e6e6e3] bg-white p-6 text-left shadow-sm hover:bg-[#f5f5f3]">
                                {SOURCE_CONFIG[source].icon}
                                <span className="mt-4 block text-lg font-bold">{source}</span>
                                <span className="mt-1 block text-sm text-slate-500">
                                    {source === 'Growth Leads' ? 'Website form enquiries' :
                                        source === 'Meta Leads' ? 'Inbound ads' : 'Calling and manual lists'}
                                </span>
                                <span className="mt-4 flex items-center gap-1 text-sm font-semibold">Open pipeline <ChevronRight size={15} /></span>
                            </button>
                        ))}
                    </div>
                    <button type="button" className="mt-5 text-sm font-semibold underline" onClick={() => setActiveTab('list')}>View all leads</button>
                </section>
            )}

            {activeTab === 'leads' && selectedSource && channelList && (
                <section>
                    <button type="button" className="mb-4 flex items-center gap-2 text-sm font-semibold"
                        onClick={() => openChannel(selectedSource)}><ArrowLeft size={16} /> Back to {selectedSource}</button>
                    <h2 className="mb-4 text-xl font-bold">{channelList === 'today' ? 'Scheduled follow-ups'
                        : channelList === 'missed' ? 'Missed follow-ups' : selectedSource}</h2>
                    <SalesLeadList key={channelList} leads={channelLeads.filter(lead =>
                        channelList === 'all' || reminderGroup(lead, new Date()) === channelList)}
                        loading={leadStatus === 'loading'} failed={leadStatus === 'error'}
                        onView={openViewModal} onBrowseSources={() => openChannel(null)} />
                </section>
            )}

            {/* ======== LEVEL 2: SERVICES SELECTION GRID ======== */}
            {activeTab === 'leads' && selectedSource && !selectedService && !channelList && (
                <div className="animate-fade-up delay-100">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                        <div className="flex items-center space-x-3.5">
                            <button 
                                onClick={() => openChannel(null)}
                                className="p-2.5 border border-[#e6e6e3] rounded-xl bg-white hover:bg-[#f5f5f3] cursor-pointer transition-colors shadow-xs"
                                title="Change category"
                            >
                                <span className="flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} /> Change category</span>
                            </button>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-2xl font-black text-[#111111] tracking-tight">{selectedSource} {isRobotriq ? 'Levels Overview' : 'Services'}</h2>
                                    <span className="px-2.5 py-0.5 text-xs font-mono font-bold bg-[#f0f0ee] text-[#111111] border border-[#e6e6e3] rounded-full">
                                        {totalSourceLeadsCount} Total Leads
                                    </span>
                                </div>
                                <p className="text-slate-500 text-xs mt-0.5 font-medium">
                                    {isRobotriq ? 'Select a level below to open its dedicated pipeline and manage leads.' : 'Select a service below to open its dedicated pipeline and manage leads.'}
                                </p>
                            </div>
                        </div>

                    </div>
                    <SalesChannelMetrics leads={channelLeads}
                        onOpen={list => setParams({ channel: selectedSource, list })} />
                    <h3 className="mb-3 font-bold">Service segmentation</h3>
                    <SalesChannelOverview key={selectedSource} source={selectedSource}
                        leads={channelLeads} services={availableServices.map(service => service.name)}
                        defaultService={isRobotriq ? ROBOTRIQ_LEVELS[0] : MASTER_SERVICES[0]}
                        onChange={created => setLeads(current => [...created.slice().reverse(), ...current])} />

                    {/* Services Cards Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {availableServices.map((service) => {
                            const cfg = getServiceConfig(service.name);

                            return (
                                <div
                                    key={service.name}
                                    role="button" tabIndex={0}
                                    onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); setSelectedService(service.name); } }}
                                    onClick={() => setSelectedService(service.name)}
                                    className="p-2 bg-[#f5f5f3]/80 rounded-[2rem] border border-slate-100 transition-all duration-300 group cursor-pointer hover:border-[#e6e6e3] hover:shadow-xl hover:-translate-y-1"
                                >
                                    <div className="bg-white rounded-[1.5rem] p-6 h-full shadow-[0_2px_20px_-8px_rgba(0,0,0,0.05)] text-left flex flex-col justify-between">
                                        <div>
                                            <div className="flex items-start justify-between mb-4">
                                                <div className="bg-[#f0f0ee] text-[#3f3f3f] p-3.5 rounded-2xl transition-all group-hover:scale-110 group-hover:rotate-6 relative shadow-xs">
                                                    {cfg.icon}
                                                    {service.alerts > 0 && (
                                                        <span className="absolute -top-2 -right-2 bg-orange-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-full border-2 border-white animate-pulse shadow-sm flex items-center">
                                                            <Bell size={8} className="mr-1" /> {service.alerts}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-right">
                                                    <span className="text-3xl font-black text-[#111111] group-hover:text-[#3f3f3f] transition-colors">
                                                        {service.count}
                                                    </span>
                                                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Leads</p>
                                                </div>
                                            </div>

                                            <h3 className="font-bold text-[#111111] text-lg group-hover:text-[#3f3f3f] transition-colors">
                                                {service.name}
                                            </h3>
                                            <p className="text-slate-500 text-xs mt-1 font-medium leading-relaxed">
                                                {cfg.description}
                                            </p>
                                        </div>

                                        {/* Stages breakdown */}
                                        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                {service.count === 0 ? (
                                                    <span className="px-2 py-0.5 rounded-md bg-[#f0f0ee] text-slate-500 font-semibold text-[10px]">
                                                        0 Leads
                                                    </span>
                                                ) : (
                                                    <>
                                                        {service.statuses.New > 0 && (
                                                            <span className="px-2 py-0.5 rounded-md bg-[#f0f0ee] text-[#111111] font-bold text-[10px]">
                                                                {service.statuses.New} New
                                                            </span>
                                                        )}
                                                        {service.statuses.Qualified > 0 && (
                                                            <span className="px-2 py-0.5 rounded-md bg-[#f0f0ee] text-[#3f3f3f] font-bold text-[10px]">
                                                                {service.statuses.Qualified} Qualified
                                                            </span>
                                                        )}
                                                        {service.statuses.Appointment > 0 && (
                                                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bold text-[10px]">
                                                                {service.statuses.Appointment} Appt
                                                            </span>
                                                        )}
                                                        {service.statuses.Converted > 0 && (
                                                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                                                                {service.statuses.Converted} Won
                                                            </span>
                                                        )}
                                                    </>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-2">
                                                <button 
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        openAddWithSource(selectedSource === 'All' ? 'Meta Leads' : selectedSource, service.name);
                                                    }}
                                                    className="p-1 px-2.5 text-[11px] font-bold text-slate-700 hover:text-[#3f3f3f] hover:bg-[#f0f0ee] border border-[#e6e6e3] rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                                                    title={`Add Lead directly to ${service.name}`}
                                                >
                                                    <Plus size={12} />
                                                    <span>Add</span>
                                                </button>
                                                <span className="text-xs font-bold text-[#3f3f3f] flex items-center gap-0.5 group-hover:translate-x-1 transition-transform">
                                                    <span>Pipeline</span>
                                                    <ChevronRight size={14} />
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* ======== LEVEL 3: LEADS KANBAN BOARD & DEDICATED MQL/SQL DASHBOARDS ======== */}
            {activeTab === 'leads' && selectedSource && selectedService && isDashboardView ? (
                <div className="flex min-w-0 flex-col animate-fade-up">
                    <MqlSqlDashboard
                        mode={dashboardMode}
                        leads={filteredSourceLeads}
                        serviceName={selectedService}
                        channelName={selectedSource}
                        onBackToPipeline={() => setDashboardMode('')}
                        onSwitchMode={setDashboardMode}
                        onViewLead={openViewModal}
                        onOpenFits={openFitsModal}
                        onMoveToQualified={handleQuickQualify}
                        onMoveBackToLeads={handleQuickRevertToLead}
                    />
                </div>
            ) : activeTab === 'leads' && selectedSource && selectedService ? (
                <div className="sales-pipeline">
                    <header className="pipeline-heading">
                        <div className="pipeline-identity">
                            <button type="button" className="pipeline-back" aria-label={isGrowth ? 'Back to channels' : `Back to ${selectedSource}`}
                                onClick={() => isGrowth ? openChannel(null) : setSelectedService(null)}>←</button>
                            <div>
                                <nav className="pipeline-crumbs" aria-label="Breadcrumb">
                                    <button type="button" onClick={() => openChannel(null)}>Lead management</button>
                                    <span aria-hidden="true">/</span>
                                    {isGrowth ? <span aria-current="page">{selectedSource}</span> : <>
                                    <button type="button" onClick={() => setSelectedService(null)}>{selectedSource}</button>
                                    <span aria-hidden="true">/</span>
                                    <span aria-current="page">{selectedService === 'All' ? 'All pipelines' : selectedService}</span>
                                    </>}
                                </nav>
                                <h1>{isGrowth ? selectedSource : selectedService === 'All' ? `All ${selectedSource}` : selectedService}
                                    <span> · {filteredSourceLeads.length} {filteredSourceLeads.length === 1 ? 'lead' : 'leads'}</span></h1>
                            </div>
                        </div>
                        <div className="pipeline-actions">
                            {isGrowth && <div role="group" aria-label="Growth lead view" className="flex rounded-full bg-white p-1">
                                {['Pipeline', 'Table'].map(view => (
                                    <button key={view} type="button" aria-pressed={growthTable === (view === 'Table')}
                                        className={growthTable === (view === 'Table') ? 'sales-primary' : ''}
                                        onClick={() => switchGrowthView(view === 'Table')}>{view}</button>
                                ))}
                            </div>}
                            <button type="button" onClick={() => setDashboardMode('mql')}>MQL dashboard <b>{mqlLeadsCount}</b></button>
                            <button type="button" onClick={() => setDashboardMode('sql')}>SQL dashboard <b>{sqlLeadsCount}</b></button>
                            <input type="search" aria-label="Search leads" placeholder="Search leads…" value={searchTerm}
                                onChange={event => setSearchTerm(event.target.value)} />
                            <LeadExportButtons leads={exportScopeLeads} name={selectedSource + '-' + selectedService + '-leads'} disabled={leadStatus !== 'ready'} />
                            <button type="button" className="sales-primary" onClick={() => openAddWithSource(selectedSource, selectedService)}>+ Add lead</button>
                        </div>
                    </header>
                    <SalesDateRange key={from + '/' + to} range={{ from, to }} label="Lead creation date (IST)"
                        onApply={updateCreationRange} onClear={() => updateCreationRange({ from: '', to: '' })} />
                    {growthTable ? (
                        <SalesLeadList leads={filteredSourceLeads} loading={leadStatus === 'loading'}
                            failed={leadStatus === 'error'} onView={openViewModal} growthView />
                    ) : <>
                    {leadStatus === 'loading' && <p className="pipeline-status" role="status">Loading leads…</p>}
                    {leadStatus === 'error' && <p className="pipeline-status" role="alert">Could not load leads. <button onClick={fetchLeads}>Retry</button></p>}

                    {/* Pipeline Top Tabs */}
                    <nav className="pipeline-tabs" aria-label="Pipeline stages">
                        <div>
                            {['Leads', 'Qualified', 'Appointment', 'Convert', 'Proposal Message'].map((tabName) => {
                                const isActive = pipelineTab === tabName;
                                
                                // Calculate count and alerts for each tab based on DB statuses mapping to tabs
                                let tabCount = 0;
                                let tabAlerts = 0;
                                const displayLeads = filteredSourceLeads;
                                
                                const getAlertCount = (leadArray) => {
                                    let alerts = 0;
                                    const now = new Date();
                                    leadArray.forEach(l => {
                                        const due = leadReminder(l);
                                        if (due && due <= now) alerts++;
                                    });
                                    return alerts;
                                };

                                if (tabName === 'Leads') {
                                    const leadsInTab = displayLeads.filter(l => !['Qualified', 'Appointment', 'Converted'].includes(l.leadStatus) && (l.rejectedFromStage || '').trim().toLowerCase() !== 'qualified');
                                    tabCount = leadsInTab.length;
                                    tabAlerts = getAlertCount(leadsInTab);
                                } else if (tabName === 'Qualified') {
                                    const leadsInTab = displayLeads.filter(l => l.leadStatus === 'Qualified' || (l.rejectedFromStage || '').trim().toLowerCase() === 'qualified');
                                    tabCount = leadsInTab.length;
                                    tabAlerts = getAlertCount(leadsInTab);
                                } else if (tabName === 'Appointment') {
                                    const leadsInTab = displayLeads.filter(l => l.leadStatus === 'Appointment');
                                    tabCount = leadsInTab.length;
                                    tabAlerts = getAlertCount(leadsInTab);
                                } else if (tabName === 'Convert') {
                                    const leadsInTab = displayLeads.filter(l => l.leadStatus === 'Converted');
                                    tabCount = leadsInTab.length;
                                    tabAlerts = getAlertCount(leadsInTab);
                                }

                                return (
                                    <button key={tabName} type="button" aria-pressed={isActive} onClick={() => setPipelineTab(tabName)}>
                                        {tabName === 'Proposal Message' ? 'Proposal message' : tabName}
                                        {tabName !== 'Proposal Message' && <b>{tabCount}</b>}
                                        {tabAlerts > 0 && <i title={`${tabAlerts} follow-ups due`} />}
                                    </button>
                                );
                            })}
                        </div>
                    </nav>

                    {/* Pipeline Tab Content */}
                    <div className="flex-1 pb-6 w-full">
                        <div className="flex w-full h-full items-start">
                            {(() => {
                                // If Proposal Message Tab
                                if (pipelineTab === 'Proposal Message') {
                                    return <div className="animate-fade-up w-full"><ProposalConfigTab key={selectedService} sourceName={selectedSource} serviceType={selectedService} /></div>;
                                }

                                const sortAlertsFirst = (a, b) => {
                                    const now = new Date();
                                    const dtA = leadReminder(a);
                                    const dtB = leadReminder(b);

                                    const isOverdueA = dtA && !Number.isNaN(+dtA) && dtA <= now;
                                    const isOverdueB = dtB && !Number.isNaN(+dtB) && dtB <= now;

                                    // 1. Leads with active/overdue alerts come FIRST!
                                    if (isOverdueA && !isOverdueB) return -1;
                                    if (!isOverdueA && isOverdueB) return 1;
                                    if (isOverdueA && isOverdueB) {
                                        return dtA - dtB; // Earliest overdue alert first
                                    }

                                    // 2. Leads due today come next
                                    const isTodayA = dtA && !Number.isNaN(+dtA) && dtA.toDateString() === now.toDateString();
                                    const isTodayB = dtB && !Number.isNaN(+dtB) && dtB.toDateString() === now.toDateString();

                                    if (isTodayA && !isTodayB) return -1;
                                    if (!isTodayA && isTodayB) return 1;
                                    if (isTodayA && isTodayB) {
                                        return dtA - dtB;
                                    }

                                    // 3. Leads with future alerts come next
                                    const hasFutureA = dtA && !Number.isNaN(+dtA) && dtA > now;
                                    const hasFutureB = dtB && !Number.isNaN(+dtB) && dtB > now;

                                    if (hasFutureA && !hasFutureB) return -1;
                                    if (!hasFutureA && hasFutureB) return 1;
                                    if (hasFutureA && hasFutureB) {
                                        return dtA - dtB;
                                    }

                                    // 4. Default: Newest leads first
                                    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
                                };

                                const getAlertStatusInfo = (lead) => {
                                    const dt = leadReminder(lead);
                                    if (!dt || Number.isNaN(+dt)) return null;
                                    const now = new Date();
                                    let status = 'upcoming';
                                    if (dt <= now) status = 'overdue';
                                    
                                    return {
                                        status,
                                        date: dt,
                                        isOverdue: dt <= now,
                                        text: dt.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })
                                    };
                                };

                                const displayLeads = filteredSourceLeads;

                                const renderLeadCard = lead => {
                                    const alert = getAlertStatusInfo(lead);
                                    const isOverdue = alert?.isOverdue;
                                    const fits = lead.fits || {};
                                    const hasFits = Boolean(fits.familiarity || fits.intention || fits.time || fits.spend);
                                    const { score, label: fitLabel } = calculateFitsScore(fits);
                                    const callback = (lead.callStatus || '').match(/^Callback \((\d+)\)$/)?.[1];
                                    const notes = callback ? [lead.callStatus, lead[`callback${callback}Description`]].filter(Boolean).join(' · ')
                                        : lead.callStatus === 'Waiting List' ? [lead.callStatus, lead.waitingListDescription].filter(Boolean).join(' · ')
                                            : lead.notes || lead.qualifiedNotes || lead.appointmentNotes;
                                    const rejected = lead.callStatus === 'Rejected' || lead.leadStatus === 'Lost';
                                    const phone = (lead.mobileNumber || '').replace(/[^+\d]/g, '');
                                    const maskedPhone = phone.replace(/(\d{5})(\d{2})\d{2}(\d)$/, '$1 $2••$3');
                                    const whatsapp = (lead.whatsappNumber || lead.mobileNumber || '').replace(/\D/g, '');
                                    const whatsappNumber = whatsapp.length === 10 ? '91' + whatsapp : whatsapp;

                                    return <article key={lead._id} className="pipeline-card" data-due={Boolean(isOverdue)}
                                        onClick={event => { if (!event.target.closest('a, button, [aria-disabled]')) openViewModal(lead); }}
                                        draggable onDragStart={event => handleDragStart(event, lead._id)}>
                                        <header>
                                            <button type="button" onClick={() => openViewModal(lead)}>{lead.customerName}</button>
                                            <span className="pipeline-temperature" data-temperature={lead.leadTemperature || 'Cold'}>{lead.leadTemperature || 'Cold'}</span>
                                        </header>
                                        <div className="pipeline-company">
                                            {(lead.companyName || lead.industry) && <p>{lead.companyName || lead.industry}</p>}
                                            {lead.location && <p>{lead.location}</p>}
                                            {isGrowth && lead.growthForm?.challenges && <p className="line-clamp-2">{lead.growthForm.challenges}</p>}
                                            {!isGrowth && selectedService === 'All' && (lead.serviceType || lead.productServiceInterested) && <p>{isRobotriq ? getLeadLevel(lead) : lead.serviceType || lead.productServiceInterested}</p>}
                                        </div>
                                        {alert && <div className="pipeline-reminder" data-due={isOverdue}>
                                            <strong>{isOverdue ? 'Follow-up due' : 'Reminder'}</strong><time dateTime={alert.date.toISOString()}>{alert.text}</time>
                                        </div>}
                                        {rejected ? <p className="pipeline-rejected">{[
                                            lead.rejectedFromStage ? 'Rejected from ' + lead.rejectedFromStage : 'Rejected', lead.rejectReason
                                        ].filter(Boolean).join(' · ')}</p> : notes && <p className="pipeline-notes">{notes}</p>}
                                        {hasFits ? <button className="pipeline-fits" type="button" aria-label="Update FITS assessment"
                                            onClick={() => openFitsModal(lead)}>
                                            <span>FITS score <strong>{score}% · {fitLabel.replace(' (70%)', '')}</strong></span>
                                            <span className="pipeline-fit-progress"><i data-hot={score >= 65} style={{ width: score + '%' }} /></span>
                                            <span className="pipeline-fit-details">
                                                <span>Familiar <b>{fits.familiarity || '—'}</b></span><span>Intent <b>{fits.intention || '—'}</b></span>
                                                <span>Time <b>{fits.time || '—'}</b></span><span>Spend <b>{fits.spend || '—'}</b></span>
                                            </span>
                                        </button> : lead.callStatus === 'Called' && <button type="button" className="pipeline-add-fits"
                                            onClick={() => openFitsModal(lead)}>+ FITS assessment</button>}
                                        <div className="pipeline-contact"><span>{maskedPhone || '—'}</span>
                                            <strong>₹{Number(lead.leadValue || 0).toLocaleString('en-IN')}</strong></div>
                                        <div className="pipeline-card-actions">
                                            {phone ? <a href={'tel:' + phone}>Call</a> : <span aria-disabled="true">Call</span>}
                                            {whatsappNumber ? <a href={'https://wa.me/' + whatsappNumber} target="_blank" rel="noreferrer">WhatsApp</a>
                                                : <span aria-disabled="true">WhatsApp</span>}
                                            <button type="button" aria-label={`Edit ${lead.customerName}`} onClick={() => openEditModal(lead)}><Pencil size={13} /></button>
                                            <button type="button" aria-label={`Delete ${lead.customerName}`} onClick={() => openDeleteModal(lead)}><Trash2 size={13} /></button>
                                        </div>
                                    </article>;
                                };

                                // If not on Leads or Qualified tab, show simple grid view of those leads (Appointment, Convert)
                                if (pipelineTab !== 'Leads' && pipelineTab !== 'Qualified') {
                                    let tabLeads = [];
                                    if (pipelineTab === 'Appointment') tabLeads = displayLeads.filter(l => l.leadStatus === 'Appointment').sort(sortAlertsFirst);
                                    else if (pipelineTab === 'Convert') tabLeads = displayLeads.filter(l => l.leadStatus === 'Converted').sort(sortAlertsFirst);

                                    const totalGridPages = Math.ceil(tabLeads.length / PAGE_SIZE) || 1;
                                    const currentGridPage = Math.min(gridPage, totalGridPages);
                                    const paginatedTabLeads = tabLeads.slice((currentGridPage - 1) * PAGE_SIZE, currentGridPage * PAGE_SIZE);

                                    return (
                                        <div className="w-full animate-fade-up flex flex-col gap-5">
                                            {tabLeads.length === 0 ? (
                                                <div className="flex items-center justify-center h-48 border-2 border-dashed border-[#e6e6e3] rounded-2xl text-slate-400 font-medium">
                                                    No leads in {pipelineTab} stage
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="pipeline-card-grid">
                                                        {paginatedTabLeads.map(lead => renderLeadCard(lead))}
                                                    </div>

                                                    {tabLeads.length > PAGE_SIZE && (
                                                        <div className="flex items-center justify-between bg-white px-6 py-3.5 rounded-2xl border border-[#e6e6e3] shadow-sm mt-2">
                                                            <span className="text-xs font-semibold text-slate-500">
                                                                Showing <strong className="text-slate-800">{(currentGridPage - 1) * PAGE_SIZE + 1}</strong> to <strong className="text-slate-800">{Math.min(currentGridPage * PAGE_SIZE, tabLeads.length)}</strong> of <strong className="text-slate-800">{tabLeads.length}</strong> leads
                                                            </span>
                                                            <div className="flex items-center space-x-2">
                                                                <button 
                                                                    onClick={() => setGridPage(p => Math.max(1, p - 1))}
                                                                    disabled={currentGridPage <= 1}
                                                                    className="px-3.5 py-1.5 bg-[#f0f0ee] hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                                                                >
                                                                    <ChevronLeft size={14} /> Previous
                                                                </button>
                                                                <span className="px-2 text-xs font-bold text-slate-600">
                                                                    Page {currentGridPage} of {totalGridPages}
                                                                </span>
                                                                <button 
                                                                    onClick={() => setGridPage(p => Math.min(totalGridPages, p + 1))}
                                                                    disabled={currentGridPage >= totalGridPages}
                                                                    className="px-3.5 py-1.5 bg-[#f0f0ee] hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                                                                >
                                                                    Next <ChevronRight size={14} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    );
                                }

                                const isQualifiedTab = pipelineTab === 'Qualified';

                                // Kanban stages: customize first column based on active tab ('Qualified' vs 'Lead')
                                const kanbanStages = [
                                    isQualifiedTab ? { status: 'Qualified', label: 'Qualified' } : { status: 'New', label: 'Lead' },
                                    { status: 'Called', label: 'Called' },
                                    { status: 'Contacted', label: 'Callback' },
                                    { status: 'Not Attend', label: 'Not attend' },
                                    { status: 'Rejected', label: 'Rejected' },
                                    { status: 'Waiting List', label: 'Waiting list' }
                                ];

                                return (
                                    <div className="pipeline-board" role="region" aria-label="Pipeline board" tabIndex={0}>
                                    {kanbanStages.map(stage => {
                                    // Custom filtering based on callStatus
                                    const kanbanDisplayLeads = isQualifiedTab
                                        ? displayLeads.filter(l => l.leadStatus === 'Qualified' || (l.rejectedFromStage || '').trim().toLowerCase() === 'qualified')
                                        : displayLeads.filter(l => !['Qualified', 'Appointment', 'Converted'].includes(l.leadStatus) && (l.rejectedFromStage || '').trim().toLowerCase() !== 'qualified');
                                    
                                    const stageLeads = kanbanDisplayLeads.filter(lead => {
                                        const status = (lead.callStatus || '').toLowerCase();
                                        if (status === 'rejected' || lead.leadStatus === 'Lost') return stage.status === 'Rejected';
                                        if (status === 'waiting list') return stage.status === 'Waiting List';
                                        if (status.includes('callback')) return stage.status === 'Contacted';
                                        if (status.includes('not attend')) return stage.status === 'Not Attend';
                                        if (status === 'called') return stage.status === 'Called';
                                        return isQualifiedTab ? stage.status === 'Qualified' : stage.status === 'New';
                                    }).sort(sortAlertsFirst);

                                    const stageAlertCount = stageLeads.filter(l => {
                                        const dt = leadReminder(l);
                                        return dt && !Number.isNaN(+dt) && dt <= new Date();
                                    }).length;

                                    const totalColPages = Math.ceil(stageLeads.length / PAGE_SIZE) || 1;
                                    const currentColPage = Math.min(kanbanPages[stage.status] || 1, totalColPages);
                                    const paginatedStageLeads = stageLeads.slice((currentColPage - 1) * PAGE_SIZE, currentColPage * PAGE_SIZE);

                                    return (
                                        <section key={stage.status} className="pipeline-column" data-stage={stage.status}
                                            onDragOver={handleDragOver} onDrop={event => handleDrop(event, stage.status)}>
                                            <header>
                                                <h3><i />{stage.label}</h3>
                                                <div>{stageAlertCount > 0 && <b className="pipeline-due-count">{stageAlertCount} due</b>}
                                                    <b>{stageLeads.length}</b></div>
                                            </header>
                                            <div className="pipeline-column-cards">
                                                {stageLeads.length === 0 ? (
                                                    <div className="h-20 flex items-center justify-center text-slate-400 text-xs font-medium border-2 border-dashed border-[#e6e6e3] rounded-xl">
                                                        Empty
                                                    </div>
                                                ) : (
                                                    paginatedStageLeads.map((lead) => renderLeadCard(lead))
                                                )}
                                            </div>

                                            {/* Column Pagination (When records > 15) */}
                                            {stageLeads.length > PAGE_SIZE && (
                                                <div className="p-1.5 px-2 bg-white/95 backdrop-blur-sm border-t border-[#e6e6e3] flex items-center justify-between text-[10px] font-semibold text-slate-600 rounded-b-2xl shadow-xs">
                                                    <button 
                                                        onClick={() => setKanbanPages(prev => ({ ...prev, [stage.status]: Math.max(1, currentColPage - 1) }))}
                                                        disabled={currentColPage <= 1}
                                                        className="px-2 py-0.5 bg-[#f0f0ee] hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed rounded font-bold text-slate-700 transition-colors flex items-center gap-0.5 cursor-pointer text-[10px]"
                                                    >
                                                        <ChevronLeft size={11} /> Prev
                                                    </button>
                                                    <span className="text-[10px] font-bold text-slate-500">
                                                        {currentColPage}/{totalColPages}
                                                    </span>
                                                    <button 
                                                        onClick={() => setKanbanPages(prev => ({ ...prev, [stage.status]: Math.min(totalColPages, currentColPage + 1) }))}
                                                        disabled={currentColPage >= totalColPages}
                                                        className="px-2 py-0.5 bg-[#f0f0ee] hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed rounded font-bold text-slate-700 transition-colors flex items-center gap-0.5 cursor-pointer text-[10px]"
                                                    >
                                                        Next <ChevronRight size={11} />
                                                    </button>
                                                </div>
                                            )}
                                        </section>
                                    );
                                })}
                                </div>
                                );
                            })()}
                        </div>
                    </div>
                    </>}
                </div>
            ) : null}

            {/* ======== TARGETS TAB ======== */}
            {activeTab === 'targets' && (
                <SalesTargetSettings canManage={['Admin', 'CEO'].includes(user?.role)} />
            )}

            {/* ======== MODALS ======== */}

            {/* View Lead Modal (Advanced with Call Status & Pipeline Move) */}
            {isViewModalOpen && selectedLead && (
                <LeadDetailsModal 
                    key={selectedLead._id}
                    lead={selectedLead}
                    pipelineTab={pipelineTab}
                    draftCallStatus={draftCallStatus}
                    proposalService={selectedService && selectedService !== 'All' ? selectedService : (isRobotriq ? getLeadLevel(selectedLead) : null)}
                    onClose={() => { setIsViewModalOpen(false); setSelectedLead(null); }} 
                    onUpdate={(savedLead) => {
                        const updatedLead = normalizeLeadStage(savedLead);
                        setLeads(current => current.map(l => l._id === updatedLead._id ? updatedLead : l));
                        setSelectedLead(updatedLead);
                    }}
                    onEdit={openEditModal}
                />
            )}

            {/* Delete Confirmation */}
            {isDeleteModalOpen && selectedLead && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-up">
                    <div className="bg-white rounded-[1.5rem] shadow-xl w-full max-w-md p-8 text-center border border-slate-100">
                        <div className="bg-red-50 border border-red-100 p-4 rounded-full w-16 h-16 flex items-center justify-center mx-auto mb-6"><Trash2 size={28} className="text-red-500" /></div>
                        <h3 className="text-xl font-black text-[#111111] mb-2 tracking-tight">Delete Lead?</h3>
                        <p className="text-slate-500 mb-8 font-medium">Are you sure you want to delete <strong className="text-slate-800">{selectedLead.customerName}</strong> ({selectedLead.leadId})? This cannot be undone.</p>
                        <div className="flex justify-center space-x-3">
                            <button onClick={() => { setIsDeleteModalOpen(false); setSelectedLead(null); }} className="px-5 py-2.5 bg-white border border-[#e6e6e3] rounded-full text-slate-600 hover:bg-[#f5f5f3] font-semibold transition-colors active:scale-95 cursor-pointer shadow-sm">Cancel</button>
                            <button onClick={handleDeleteLead} className="px-5 py-2.5 bg-red-600 text-white rounded-full hover:bg-red-700 font-semibold transition-colors active:scale-95 cursor-pointer shadow-sm shadow-red-600/20">Yes, Delete</button>
                        </div>
                    </div>
                </div>
            )}

            {/* FITS Assessment Modal */}
            <FitsModal
                lead={fitsLead}
                isOpen={isFitsModalOpen}
                onClose={() => { setIsFitsModalOpen(false); setFitsLead(null); }}
                onUpdate={(savedLead, qualified) => {
                    const updatedLead = normalizeLeadStage(savedLead);
                    setLeads(current => current.map(l => l._id === updatedLead._id ? updatedLead : l));
                    if (qualified) {
                        setPipelineTab('Qualified');
                    }
                }}
            />
        </Layout>
    );
}
