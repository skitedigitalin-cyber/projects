const mongoose = require('../node_modules/mongoose');
require('../node_modules/dotenv').config({ path: 'backend/.env' });

async function run() {
    await mongoose.connect(process.env.MONGO_URI);
    const Tenant = require('../models/Tenant');
    const User = require('../models/User');

    const tenantId = '6af80382cd05a7684be1c190';
    await Tenant.updateOne({ _id: tenantId }, { $pull: { activeModules: 'projects' } });
    await User.updateOne({ tenantId, email: 'sasi@gmail.com' }, { $pull: { activeModules: 'projects' } });

    const tenant = await Tenant.findById(tenantId);
    console.log('Updated minepower activeModules:', tenant.activeModules);
    process.exit(0);
}

run().catch(console.error);
