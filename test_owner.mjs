import mongoose from 'mongoose';
import 'dotenv/config';

// Import models
import { Assignment } from './backend/src/modules/assignment/assignment.model.js';
import { Subject } from './backend/src/modules/subject/subject.model.js';
import { Semester } from './backend/src/modules/semester/semester.model.js';
import { resolveSubjectOwner } from './backend/src/utils/ownership.js';

async function check() {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/studymate');
    const assignment = await Assignment.findOne();
    if (!assignment) {
        console.log("No assignments found");
        process.exit(0);
    }
    console.log("Found Assignment:", assignment._id);
    console.log("Assignment subjectId:", assignment.subjectId);
    
    const owner = await resolveSubjectOwner(assignment.subjectId);
    console.log("Owner ID:", owner);
    process.exit(0);
}
check();
