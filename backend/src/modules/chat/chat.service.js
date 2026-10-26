import Conversation from './chat.model.js';
import aiClient from '../../services/ai/ai.client.js';
import logger from '../../utils/logger.js';

// BE-3: the three console.error calls below became structured logs. This is a
// service, not a handler, so it has no `req` and therefore no request-scoped
// logger — the module-level `logger` is the central mechanism available here.
// All three sit on the streaming path, where a thrown error cannot reach the
// central error middleware, so the logging is the only record of them.


export const getConversationHistory = async (referenceId, userId) => {
    let conversation = await Conversation.findOne({ lectureId: referenceId, userId });
    
    // If it doesn't exist, create an empty one
    if (!conversation) {
        conversation = await Conversation.create({
            lectureId: referenceId,
            userId,
            title: 'Lecture Chat',
            messages: []
        });
    }
    
    return conversation;
};

// videoId is optional and trails the existing arguments, so callers that do not
// pass it behave exactly as before.
export const handleChatStream = async (referenceId, userId, messageContent, res, videoId = null) => {
    // 1. Get or create conversation
    let conversation = await getConversationHistory(referenceId, userId);
    
    // Extract history BEFORE appending the new user message.
    // The AI service used to keep 12 turns (6 pairs) in memory.
    const MAX_MESSAGES_PER_SESSION = 12;
    const previousMessages = conversation.messages.slice(-MAX_MESSAGES_PER_SESSION).map(msg => ({
        role: msg.role,
        content: msg.content
    }));

    // 2. Append user message
    conversation.messages.push({
        role: 'user',
        content: messageContent,
        citations: []
    });
    await conversation.save();

    // 3. Open stream to FastAPI.
    // userId is required, not optional: without it the AI service searches every
    // user's material instead of only this user's.
    // sessionId keys the chat history on the AI service. A conversation is already
    // unique per (lectureId, userId), so sending its id keeps every user's history
    // separate. Without it the AI service cannot tell two users' turns apart.
    const filters = {
        userId: userId.toString()
    };

    const { Assignment } = await import('../assignment/assignment.model.js');
    const assignment = await Assignment.findById(referenceId);
    
    let queryForAI = messageContent;
    if (assignment) {
        filters.subjectId = assignment.subjectId.toString();
        // If the assignment has questions, inject them so the assistant knows the exact questions to solve
        if (assignment.questions && assignment.questions.length > 0) {
            const formattedQuestions = assignment.questions.map(q => {
                let text = `[${q.questionNumber || 'Question'}] (${q.type || 'task'}): ${q.text}`;
                if (q.mcqOptions && q.mcqOptions.length) {
                    text += `\nOptions:\n${q.mcqOptions.map(opt => `  ${opt}`).join('\n')}`;
                }
                return text;
            }).join('\n\n');

            queryForAI = `Assignment: "${assignment.title}"\n${assignment.instructions ? 'Instructions: ' + assignment.instructions.trim() + '\n' : ''}\nAssignment Questions:\n${formattedQuestions}\n\nStudent Prompt: ${messageContent}\n\nPlease solve each question asked in the assignment systematically with step-by-step explanations, math derivations, and reference to lecture concepts.`;
        } else if (assignment.instructions) {
            queryForAI = `Assignment: "${assignment.title}"\nInstructions: ${assignment.instructions.trim()}\n\nStudent Prompt: ${messageContent}`;
        }
    } else {
        filters.lectureId = referenceId.toString();
    }

    if (videoId) {
        filters.videoId = videoId.toString();
        delete filters.lectureId;
    }

    const aiPayload = {
        query: queryForAI,
        filters,
        sessionId: conversation._id.toString(),
        stream: true,
        history: previousMessages
    };

    try {
        // BE-2: the stream now opens through the shared client, so chat gets the
        // same address and configuration as every other AI call. `stream()`
        // disables both the timeout and retry — a timer would sever a long
        // answer mid-token, and reissuing a request whose bytes the student may
        // already be reading would restart the answer mid-sentence.
        //
        // The response below is the raw axios stream, unchanged: everything
        // after this line — the SSE headers, the byte-for-byte pipe, the event
        // parsing and the persistence — is exactly as it was.
        const aiResponse = await aiClient.stream('/api/v1/chat/stream', aiPayload);

        // Setup headers for SSE on the Express response
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        let assistantContent = '';
        let citations = [];
        let sseBuffer = '';

        // 4. Pipe chunks to client and intercept them to build final message
        aiResponse.data.on('data', (chunk) => {
            // Write to client
            res.write(chunk);

            sseBuffer += chunk.toString('utf8');
            const lines = sseBuffer.split('\n');
            // Keep incomplete trailing line in buffer
            sseBuffer = lines.pop() || '';

            // Parse chunk lines to capture content and sources
            for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed.startsWith('data: ')) {
                    const dataStr = trimmed.slice(6).trim();
                    if (dataStr === '[DONE]') continue;
                    
                    try {
                        const dataObj = JSON.parse(dataStr);
                        if (dataObj.type === 'token') {
                            assistantContent += dataObj.content || '';
                        } else if (dataObj.type === 'sources') {
                            citations = dataObj.sources || [];
                        }
                    } catch (err) {
                        // Ignore parse errors on partial chunks if any
                    }
                }
            }
        });

        aiResponse.data.on('end', async () => {
            try {
                // Parse any remaining buffer
                if (sseBuffer.trim().startsWith('data: ')) {
                    const dataStr = sseBuffer.trim().slice(6).trim();
                    if (dataStr !== '[DONE]') {
                        try {
                            const dataObj = JSON.parse(dataStr);
                            if (dataObj.type === 'token') {
                                assistantContent += dataObj.content || '';
                            } else if (dataObj.type === 'sources') {
                                citations = dataObj.sources || [];
                            }
                        } catch {}
                    }
                }

                // 5. Save assistant message when stream completes
                if (assistantContent && assistantContent.trim()) {
                    conversation.messages.push({
                        role: 'assistant',
                        content: assistantContent.trim(),
                        citations: citations
                    });
                    await conversation.save();
                } else {
                    logger.warn('AI stream completed without generating content; not saving empty assistant response');
                }
            } catch (err) {
                logger.error({ err }, 'Error saving conversation');
            } finally {
                res.end();
            }
        });

        aiResponse.data.on('error', (err) => {
            logger.error({ err }, 'Error in AI Service stream');
            res.end();
        });

    } catch (error) {
        logger.error({ err: error }, 'Failed to connect to AI Service');
        if (!res.headersSent) {
            res.status(502).json({ success: false, message: 'AI Service unavailable' });
        } else {
            res.write(`data: ${JSON.stringify({ type: 'error', content: 'AI Service disconnected' })}\n\n`);
            res.end();
        }
    }
};
