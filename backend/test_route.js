import mongoose from 'mongoose';
import * as ownership from './src/utils/ownership.js';

async function run() {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://mongo:27017/studymate');
    const id = '6ac781c0e3c5f93cb1253715';
    
    // Simulate what resolveChatOwner does:
    let owner = await ownership.resolveMaterialOwner({ lectureId: id, videoId: id });
    if (!owner) {
        const { Assignment } = await import('./src/modules/assignment/assignment.model.js');
        const assignment = await Assignment.findById(id).select('subjectId');
        console.log("Assignment:", assignment);
        if (assignment) {
            owner = await ownership.resolveSubjectOwner(assignment.subjectId);
        }
    }
    
    console.log("Owner resolved by resolveChatOwner logic:", owner);
    const userId = '6aba770e08448a8e64a89059';
    console.log("isOwnedBy:", ownership.isOwnedBy(owner, userId));
    process.exit(0);
}
run().catch(console.error);
