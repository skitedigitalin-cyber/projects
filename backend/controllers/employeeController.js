const Employee = require('../models/Employee');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const privilegedRoles = ['Admin', 'CEO'];
const employeeFields = [
    'employeeId', 'firstName', 'lastName', 'phone', 'dob', 'photo', 'department', 'designation',
    'role', 'shift', 'workLocation', 'employmentType', 'dateOfJoining', 'salaryBasic',
    'perDaySalary', 'panNumber', 'aadharNumber', 'bankName', 'accountNumber', 'ifscCode', 'status'
];

exports.requireEmployeeManager = async (req, res, next) => {
    const { userId, tenantId } = req.user;
    const manager = await User.findOne({ _id: userId, tenantId, isActive: { $ne: false } })
        .select('role activeModules');
    if (!manager || (!privilegedRoles.includes(manager.role) && !manager.activeModules.includes('hr'))) {
        return res.status(403).json({ message: 'HR access required' });
    }
    req.employeeManager = manager;
    next();
};

function canManageRole(manager, role) {
    if (role === 'CEO') return manager.role === 'CEO';
    return role !== 'Admin' || privilegedRoles.includes(manager.role);
}

function employeeWriteError(res, error) {
    if (error.code === 11000) {
        const message = error.keyPattern?.employeeId ? 'Employee ID already exists' : 'User or employee with this email already exists';
        return res.status(409).json({ message });
    }
    return res.status(500).json({ message: 'Server Error', error: error.message });
}

exports.getEmployees = async (req, res) => {
    try {
        const employees = await Employee.find({ tenantId: req.user.tenantId })
            .populate({ path: 'userId', match: { tenantId: req.user.tenantId }, select: 'email role activeModules isActive' })
            .sort({ createdAt: -1 });
        res.json(employees);
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

exports.createEmployee = async (req, res) => {
    try {
        const { 
            employeeId, firstName, lastName, fullName, email, phone, dob, photo, department, designation, 
            shift, dateOfJoining, joiningDate, password, role, empRole, activeModules, perDaySalary, salary, salaryBasic,
            panNumber, aadharNumber, bankName, accountNumber, accNumber, ifscCode 
        } = req.body;

        const resolvedEmpId = (employeeId || req.body.empId || '').trim();
        if (!resolvedEmpId) {
            return res.status(400).json({ message: 'Employee ID is required' });
        }

        const resolvedFirstName = firstName || (fullName ? fullName.trim().split(' ')[0] : 'Employee');
        const resolvedLastName = lastName !== undefined ? lastName : (fullName ? fullName.trim().split(' ').slice(1).join(' ') : '');
        const resolvedFullName = fullName || `${resolvedFirstName} ${resolvedLastName}`.trim();
        const resolvedRole = role || empRole || 'Employee';
        if (resolvedRole === 'CEO' || !canManageRole(req.employeeManager, resolvedRole)) {
            return res.status(403).json({ message: 'You cannot assign this role' });
        }
        const { tenantId } = req.user;
        const resolvedPerDaySalary = Number(perDaySalary) || Number(salary) || 0;
        const resolvedDateOfJoining = dateOfJoining || joiningDate || new Date();
        const resolvedAccNumber = accountNumber || accNumber || '';
        
        // Enforce Free Trial limits (Max 5 employees during 30-day trial)
        const tenant = await Tenant.findById(req.user.tenantId);
        if (tenant && tenant.status === 'trial') {
            const activeEmpCount = await Employee.countDocuments({ tenantId: req.user.tenantId, status: { $ne: 'Inactive' } });
            const maxAllowed = tenant.maxEmployees || 5;
            if (activeEmpCount >= maxAllowed) {
                return res.status(403).json({ 
                    message: `30-Day Free Trial limit reached! You can add up to ${maxAllowed} employees on the free trial. Please upgrade to add more employees.` 
                });
            }
        }

        const normalizedEmail = (email || `${resolvedEmpId.toLowerCase().replace(/[^a-z0-9]/g, '')}@robotriq.com`).trim().toLowerCase();
        // Check if user or employee email already exists
        const userExists = await User.exists({ tenantId, email: normalizedEmail });
        const empExistsByEmail = await Employee.exists({ tenantId, email: normalizedEmail });
        if (userExists || empExistsByEmail) return res.status(400).json({ message: 'User or employee with this email already exists' });

        // Check if Employee ID exists
        let empExists = await Employee.findOne({ tenantId: req.user.tenantId, employeeId: resolvedEmpId });
        if (empExists) return res.status(400).json({ message: 'Employee ID already exists' });

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password || 'Skite@123', salt);

        // Create User account for the employee
        const user = new User({
            tenantId: req.user.tenantId,
            name: resolvedFullName,
            email: normalizedEmail,
            password: hashedPassword,
            role: resolvedRole,
            activeModules: activeModules || []
        });

        // Create Employee profile
        const employee = new Employee({
            tenantId: req.user.tenantId,
            userId: user._id,
            employeeId: resolvedEmpId,
            firstName: resolvedFirstName,
            lastName: resolvedLastName,
            email: normalizedEmail,
            phone: phone || '',
            dob: dob || '',
            photo: photo || '',
            department: department || '',
            designation: designation || '',
            role: resolvedRole,
            shift: shift || 'General',
            dateOfJoining: resolvedDateOfJoining,
            perDaySalary: resolvedPerDaySalary,
            salaryBasic: Number(salaryBasic) || 0,
            panNumber: panNumber ? panNumber.trim().toUpperCase() : '',
            aadharNumber: aadharNumber ? aadharNumber.trim() : '',
            bankName: bankName ? bankName.trim() : '',
            accountNumber: resolvedAccNumber ? resolvedAccNumber.trim() : '',
            ifscCode: ifscCode ? ifscCode.trim().toUpperCase() : '',
            status: 'Active'
        });
        await mongoose.connection.transaction(async session => {
            await user.save({ session });
            await employee.save({ session });
        });

        res.status(201).json(employee);
    } catch (error) {
        return employeeWriteError(res, error);
    }
};

exports.updateEmployee = async (req, res) => {
    try {
        const { tenantId } = req.user;
        const { id } = req.params;
        const { email, role, activeModules, password } = req.body;
        const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (email !== undefined && !normalizedEmail) {
            return res.status(400).json({ message: 'Enter a valid login email' });
        }

        const result = await mongoose.connection.transaction(async session => {
            const employee = await Employee.findOne({ _id: id, tenantId }).session(session);
            if (!employee) return { status: 404, message: 'Employee not found' };
            const user = employee.userId && await User.findOne({ _id: employee.userId, tenantId }).session(session);
            if (!canManageRole(req.employeeManager, user?.role || employee.role) ||
                (role && (role === 'CEO' && user?.role !== 'CEO' || !canManageRole(req.employeeManager, role)))) {
                return { status: 403, message: 'You cannot manage this role' };
            }

            for (const field of employeeFields) {
                if (req.body[field] !== undefined) employee[field] = req.body[field];
            }
            if (normalizedEmail) {
                const existingEmployee = await Employee.exists({
                    tenantId, email: normalizedEmail, _id: { $ne: employee._id }
                }).session(session);
                const loginFilter = { tenantId, email: normalizedEmail };
                if (user) loginFilter._id = { $ne: user._id };
                const existingUser = await User.exists(loginFilter).session(session);
                if (existingEmployee || existingUser) {
                    return { status: 409, message: 'User or employee with this email already exists' };
                }
                employee.email = normalizedEmail;
                if (user) user.email = normalizedEmail;
            }

            if (user) {
                if (req.body.status) user.isActive = employee.status === 'Active';
                if (req.body.firstName || req.body.lastName) {
                    user.name = [employee.firstName, employee.lastName].filter(Boolean).join(' ');
                }
                if (role) user.role = role;
                if (activeModules !== undefined) user.activeModules = activeModules;
                if (password?.trim()) user.password = await bcrypt.hash(password, 10);
                await user.save({ session });
            }
            await employee.save({ session });
            return { employee };
        });

        if (result.status) return res.status(result.status).json({ message: result.message });
        return res.json(result.employee);
    } catch (error) {
        return employeeWriteError(res, error);
    }
};

exports.deleteEmployee = async (req, res) => {
    try {
        const { tenantId } = req.user;
        const result = await mongoose.connection.transaction(async session => {
            const employee = await Employee.findOne({ _id: req.params.id, tenantId }).session(session);
            if (!employee) return { status: 404, message: 'Employee not found' };
            const user = employee.userId && await User.findOne({ _id: employee.userId, tenantId }).session(session);
            if (!canManageRole(req.employeeManager, user?.role || employee.role)) {
                return { status: 403, message: 'You cannot manage this role' };
            }

            if (req.query.permanent === 'true') {
                if (user) await user.deleteOne({ session });
                await employee.deleteOne({ session });
                return { status: 200, message: 'Employee permanently deleted from database' };
            }

            if (user) {
                user.isActive = false;
                await user.save({ session });
            }
            employee.status = 'Inactive';
            await employee.save({ session });
            return { status: 200, message: 'Employee marked as inactive (Deactivated)' };
        });
        return res.status(result.status).json({ message: result.message });
    } catch (error) {
        return employeeWriteError(res, error);
    }
};
