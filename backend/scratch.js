import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

import { getAccessToken } from './src/modules/classroom/classroom.service.js';
import { createGoogleApis, listCourseWorkMaterials, listCourseWork } from './src/services/google/classroom.client.js';

async function run() {
    await mongoose.connect(process.env.MONGO_URI);
    const userId = '6aba770e08448a8e64a89059';
    const courseId = '875787599024';

    const accessToken = await getAccessToken(userId);
    const apis = createGoogleApis(accessToken);
    
    const materials = await listCourseWorkMaterials(apis, courseId);
    console.log("Materials:", JSON.stringify(materials, null, 2));

    const coursework = await listCourseWork(apis, courseId);
    console.log("CourseWork:", JSON.stringify(coursework, null, 2));

    process.exit(0);
}

run().catch(console.error);
