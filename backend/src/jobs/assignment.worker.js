import { Worker } from 'bullmq';
import redisConnection from '../queue/redis.connection.js';
import { Assignment } from '../modules/assignment/assignment.model.js';
import aiClient from '../services/ai/ai.client.js';

// ARCH-1: the handler is named and exported, and the Worker is built on demand.
//
// This module used to construct its Worker as a side effect of being imported,
// and `server.js` imported it -- so every API process became a job consumer.
// Extracting the handler is what let the construction move; the body below is
// unchanged.
export const processAssignment = async (job) => {
    const { assignmentId } = job.data;

    const assignment = await Assignment.findById(assignmentId);
    if (!assignment) {
        throw new Error(`Assignment with ID ${assignmentId} not found`);
    }

    try {

        
        console.log(`Starting extraction for assignment ${assignmentId}`);
        
        // BE-2: `retry: false` is deliberate and load-bearing. This call runs
        // inside a BullMQ job that already retries, so letting the client retry
        // as well would turn 3 job attempts into 9 requests against the AI
        // service. BullMQ owns retrying for this path; the client supplies only
        // the address, the timeout and the common configuration.
        const response = await aiClient.post('/api/v1/assignment/extract', {
            fileUrl: assignment.fileUrl
        }, {
            retry: false,
            timeout: 300000 // 5 minutes, unchanged
        });

        if (response.status === 200 && response.data.questions) {
            assignment.questions = response.data.questions;
            assignment.instructions = response.data.instructions;
            assignment.extractionMetadata = response.data.extractionMetadata;
            assignment.status = 'parsed';
            await assignment.save();
            console.log(`Successfully parsed assignment ${assignmentId}`);
        } else {
            throw new Error('Invalid response from AI Service');
        }

    } catch (error) {
        console.error(`Error processing assignment ${assignmentId}:`, error);
        assignment.status = 'failed';
        assignment.errorDetails = error.message;
        await assignment.save();
        throw error; // Re-throw to trigger BullMQ retry/fail mechanics
    }
};

export const createAssignmentWorker = () => {
    const worker = new Worker('assignment-extraction', processAssignment, {
        connection: redisConnection,
        concurrency: 5 // PERF-2: Increased from 1. Extraction relies on external AI service, which handles its own load.
    });

    worker.on('failed', (job, err) => {
        console.error(`Assignment Job ${job.id} failed with error ${err.message}`);
    });

    return worker;
};
