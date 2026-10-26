/**
 * Verification suite for ARCH-4 Stateless Chat implementation.
 * 
 * WHAT IT VALIDATES
 *   That the Express backend correctly pulls the chat history from MongoDB and 
 *   injects it into the AI service payload, proving it drives statelessness on the AI service.
 * 
 * WHICH PUBLIC APIS IT PROTECTS
 *   src/modules/chat/chat.service.js: handleChatStream payload generation.
 * 
 * HOW IT WORKS
 *   Mocks the AI client to intercept the payload it receives. Seeds MongoDB with previous
 *   messages. Calls the endpoint and asserts that the `history` property exists and is correctly populated.
 */

import { strict as assert } from 'assert';
import mongoose from 'mongoose';
import { handleChatStream } from './src/modules/chat/chat.service.js';
import Conversation from './src/modules/chat/chat.model.js';
import aiClient from './src/services/ai/ai.client.js';

let passed = 0;
let failed = 0;

const log = (msg) => console.log(`[TEST] ${msg}`);
const pass = (msg) => { console.log(`  [PASS] ${msg}`); passed++; };
const fail = (msg, err) => { console.error(`  [FAIL] ${msg}`); console.error(err); failed++; };

async function runTests() {
    log('Connecting to mock database...');
    // We use a standalone in-memory connection or just a local test db
    await mongoose.connect('mongodb://localhost:27017/studymate_test_statelessness', {
        useNewUrlParser: true,
        useUnifiedTopology: true
    });
    
    await Conversation.deleteMany({});
    
    // Mock res object
    const res = {
        setHeader: () => {},
        write: () => {},
        end: () => {},
        status: () => ({ json: () => {} })
    };

    let interceptedPayload = null;
    
    // Mock aiClient.stream
    const originalStream = aiClient.stream;
    aiClient.stream = async (url, payload) => {
        interceptedPayload = payload;
        return {
            data: {
                on: (event, cb) => {
                    if (event === 'end') {
                        // simulate immediate end so the promise resolves
                        setImmediate(cb);
                    }
                }
            }
        };
    };

    try {
        log('Creating dummy conversation...');
        const lectureId = new mongoose.Types.ObjectId();
        const userId = new mongoose.Types.ObjectId();
        
        const conv = await Conversation.create({
            lectureId,
            userId,
            title: 'Test Chat',
            messages: [
                { role: 'user', content: 'Turn 1 Question' },
                { role: 'assistant', content: 'Turn 1 Answer' }
            ]
        });

        log('Invoking handleChatStream...');
        // Execute the service
        await handleChatStream(lectureId, userId, "Turn 2 Question", res);

        log('Verifying AI payload...');
        try {
            assert.ok(interceptedPayload, 'aiPayload was intercepted');
            assert.strictEqual(interceptedPayload.query, 'Turn 2 Question', 'Query is the latest message');
            assert.ok(Array.isArray(interceptedPayload.history), 'History is an array');
            assert.strictEqual(interceptedPayload.history.length, 2, 'History contains the 2 previous messages');
            assert.strictEqual(interceptedPayload.history[0].role, 'user', 'History 0 role matches');
            assert.strictEqual(interceptedPayload.history[0].content, 'Turn 1 Question', 'History 0 content matches');
            assert.strictEqual(interceptedPayload.history[1].role, 'assistant', 'History 1 role matches');
            assert.strictEqual(interceptedPayload.history[1].content, 'Turn 1 Answer', 'History 1 content matches');
            
            // Wait a moment for async save to finish in handleChatStream
            await new Promise(resolve => setTimeout(resolve, 100));
            
            const updatedConv = await Conversation.findById(conv._id);
            assert.strictEqual(updatedConv.messages.length, 4, 'Conversation saved new user and assistant (empty) messages');
            assert.strictEqual(updatedConv.messages[2].content, 'Turn 2 Question', 'Saved user message');

            pass('History injection successfully validated');
        } catch (e) {
            fail('History injection failed validation', e);
        }

    } finally {
        aiClient.stream = originalStream;
        await mongoose.disconnect();
    }

    log(`Test Suite Complete. Passed: ${passed}, Failed: ${failed}`);
    process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(e => {
    console.error(e);
    process.exit(1);
});
