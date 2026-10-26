import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

import { startSyncRun } from './src/modules/classroom/classroom.service.js';

async function run() {
    await mongoose.connect(process.env.MONGO_URI);
    const userId = '6aba770e08448a8e64a89059';
    
    await startSyncRun(userId);

    console.log('Queued sync manually via service');
    process.exit(0);
}

run().catch(console.error);
