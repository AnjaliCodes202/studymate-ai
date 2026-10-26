import mongoose from 'mongoose';
import 'dotenv/config';

import { Assignment } from './src/modules/assignment/assignment.model.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { Semester } from './src/modules/semester/semester.model.js';
import { resolveSubjectOwner } from './src/utils/ownership.js';

async function check() {
    try {
        await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/studymate');
        const assignments = await Assignment.find();
        console.log(`Found ${assignments.length} assignments in total.`);
        
        for (const assignment of assignments) {
            console.log("\nAssignment ID:", assignment._id);
            console.log("Subject ID:", assignment.subjectId);
            
            const subject = await Subject.findById(assignment.subjectId);
            console.log("Subject found:", !!subject);
            if (subject) {
                console.log("Subject semesterId:", subject.semesterId);
                const semester = await Semester.findById(subject.semesterId);
                console.log("Semester found:", !!semester);
                if (semester) {
                    console.log("Semester userId:", semester.userId);
                }
            }
            
            const ownerId = await resolveSubjectOwner(assignment.subjectId);
            console.log("Resolved ownerId from subject:", ownerId);
        }
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}
check();
