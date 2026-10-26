import mongoose from 'mongoose';
import { resolveMaterialOwner, resolveSubjectOwner, isOwnedBy } from './src/utils/ownership.js';
import { Assignment } from './src/modules/assignment/assignment.model.js';

async function check() {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://mongo:27017/studymate');
    const id = '6ac781c0e3c5f93cb1253715';
    const userId = '6aba770e08448a8e64a89059';

    console.log("Checking Assignment", id);
    const assignment = await Assignment.findById(id).select('subjectId');
    console.log("Assignment:", assignment);

    if (assignment) {
        const ownerId = await resolveSubjectOwner(assignment.subjectId);
        console.log("Resolved ownerId:", ownerId);
        console.log("isOwnedBy:", isOwnedBy(ownerId, userId));
    }
    
    process.exit(0);
}
check().catch(console.error);
