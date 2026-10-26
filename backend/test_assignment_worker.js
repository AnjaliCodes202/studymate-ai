import mongoose from 'mongoose';
import { Assignment } from './src/modules/assignment/assignment.model.js';
import { processAssignment } from './src/jobs/assignment.worker.js';
import aiClient from './src/services/ai/ai.client.js';

process.env.AI_SERVICE_TOKEN = 'test-token';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/studymate_test_assignment_worker';

const FAILS = [];
const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const main = async () => {
    console.log('\nBE-9 - Assignment worker state handling\n');

    await mongoose.connect(MONGO_URI);
    await Assignment.deleteMany({}); // Isolated state

    // Intercept aiClient to mock AI responses
    let aiResponse = null;
    let requestCount = 0;
    
    const originalPost = aiClient.post;
    aiClient.post = async (url, data, options) => {
        requestCount++;
        check('AI client is instructed not to retry itself', options.retry === false);
        if (aiResponse instanceof Error) {
            throw aiResponse;
        }
        return aiResponse;
    };

    try {
        console.log('\n1. Successful assignment processing');
        const a1 = await Assignment.create({
            subjectId: new mongoose.Types.ObjectId(),
            title: 'Test 1',
            fileUrl: 'http://example.com/file1.pdf',
            status: 'uploaded'
        });
        
        requestCount = 0;
        aiResponse = {
            status: 200,
            data: { questions: [{ text: 'Q1', type: 'theory' }], instructions: 'do this' }
        };
        
        await processAssignment({ data: { assignmentId: a1._id.toString() } });
        
        const finalA1 = await Assignment.findById(a1._id);
        check('status changes to parsed', finalA1.status === 'parsed');
        check('questions are populated', finalA1.questions.length === 1);
        check('only 1 request sent', requestCount === 1);

        console.log('\n2. Retryable AI failures');
        const a2 = await Assignment.create({
            subjectId: new mongoose.Types.ObjectId(),
            title: 'Test 2',
            fileUrl: 'http://example.com/file2.pdf',
            status: 'uploaded'
        });
        
        requestCount = 0;
        const retryableErr = new Error('Connection refused');
        retryableErr.code = 'ECONNREFUSED';
        aiResponse = retryableErr;
        
        let threw2 = false;
        try {
            await processAssignment({ data: { assignmentId: a2._id.toString() } });
        } catch (e) {
            threw2 = true;
        }
        
        const finalA2 = await Assignment.findById(a2._id);
        check('throws error to BullMQ for retry', threw2);
        check('status is marked as failed for the attempt', finalA2.status === 'failed');

        console.log('\n3. Non-retryable AI failures');
        const a3 = await Assignment.create({
            subjectId: new mongoose.Types.ObjectId(),
            title: 'Test 3',
            fileUrl: 'http://example.com/file3.pdf',
            status: 'uploaded'
        });
        
        requestCount = 0;
        const nonRetryableErr = new Error('Bad Request');
        nonRetryableErr.response = { status: 400 };
        aiResponse = nonRetryableErr;
        
        let threw3 = false;
        try {
            await processAssignment({ data: { assignmentId: a3._id.toString() } });
        } catch (e) {
            threw3 = true;
        }
        
        const finalA3 = await Assignment.findById(a3._id);
        check('throws error to BullMQ for retry', threw3);
        check('status is marked as failed', finalA3.status === 'failed');

        console.log('\n4. Malformed AI responses (no false success)');
        const a4 = await Assignment.create({
            subjectId: new mongoose.Types.ObjectId(),
            title: 'Test 4',
            fileUrl: 'http://example.com/file4.pdf',
            status: 'uploaded'
        });
        
        requestCount = 0;
        aiResponse = {
            status: 200,
            data: { message: 'I have no questions' } // missing questions array
        };
        
        let threw4 = false;
        try {
            await processAssignment({ data: { assignmentId: a4._id.toString() } });
        } catch (e) {
            threw4 = true;
        }
        
        const finalA4 = await Assignment.findById(a4._id);
        check('throws error on malformed response', threw4);
        check('no false success on malformed response', finalA4.status === 'failed');
        check('error details reflect malformed response', finalA4.errorDetails === 'Invalid response from AI Service');

        console.log('\n5. Persistence failure handling');
        const a5 = await Assignment.create({
            subjectId: new mongoose.Types.ObjectId(),
            title: 'Test 5',
            fileUrl: 'http://example.com/file5.pdf',
            status: 'uploaded'
        });
        
        requestCount = 0;
        aiResponse = {
            status: 200,
            data: { questions: [{ text: 'Q1', type: 'INVALID_ENUM' }] }
        };
        
        let threw5 = false;
        try {
            await processAssignment({ data: { assignmentId: a5._id.toString() } });
        } catch (e) {
            threw5 = true;
        }
        
        const finalA5 = await Assignment.findById(a5._id);
        check('throws error on persistence failure', threw5);
        check('keeps status safely as uploaded or changes to failed', finalA5.status === 'uploaded' || finalA5.status === 'failed');

    } finally {
        aiClient.post = originalPost;
        await mongoose.connection.close();
    }

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
    return FAILS.length ? 1 : 0;
};

main().then((code) => process.exit(code)).catch((e) => {
    console.error(e);
    process.exit(1);
});
