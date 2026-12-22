import Conversation from './chat.model.js';
import aiClient from '../../services/ai/ai.client.js';
import logger from '../../utils/logger.js';
import { formatExtractedQuestionText } from '../assignment/assignment.service.js';

// BE-3: the three console.error calls below became structured logs. This is a
// service, not a handler, so it has no `req` and therefore no request-scoped
// logger — the module-level `logger` is the central mechanism available here.
// All three sit on the streaming path, where a thrown error cannot reach the
// central error middleware, so the logging is the only record of them.

const formatVideoTimestamp = (sec = 0) => {
    const safe = Math.max(0, Math.floor(Number(sec) || 0));
    const m = String(Math.floor(safe / 60)).padStart(2, '0');
    const s = String(safe % 60).padStart(2, '0');
    return `${m}:${s}`;
};

const buildVideoTranscriptContext = (segments = [], queryText = '', videoId = '', maxChars = 2600) => {
    if (!Array.isArray(segments) || segments.length === 0) {
        return { contextText: '', citations: [] };
    }

    // Group fine-grained captions into ~35s chunks so the LLM sees full sentences cleanly.
    const windows = [];
    let cur = null;
    for (const seg of segments) {
        const text = String(seg.text || '').trim();
        if (!text) continue;
        const start = Number(seg.start) || 0;
        const end = Number(seg.end) || start;
        if (!cur || (start - cur.start >= 35 && cur.text.length >= 180)) {
            if (cur) windows.push(cur);
            cur = { start, end, text };
        } else {
            cur.end = Math.max(cur.end, end);
            cur.text = `${cur.text} ${text}`;
        }
    }
    if (cur) windows.push(cur);
    if (windows.length === 0) return { contextText: '', citations: [] };

    const isSummaryQuery = /\b(summary|summarize|summarise|overview|topics|about|explain|notes|key points|takeaways)\b/i.test(queryText);
    const queryWords = (String(queryText || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [])
        .filter((w) => !['video', 'this', 'what', 'give', 'summary', 'please', 'explain', 'about', 'does'].includes(w));

    let chosen = [];
    if (!isSummaryQuery && queryWords.length > 0) {
        const scored = windows
            .map((w) => {
                const lower = w.text.toLowerCase();
                const hits = queryWords.reduce((sum, tok) => sum + (lower.includes(tok) ? 1 : 0), 0);
                return { ...w, hits };
            })
            .filter((w) => w.hits > 0)
            .sort((a, b) => b.hits - a.hits);
        if (scored.length > 0) {
            chosen = scored.slice(0, 6).sort((a, b) => a.start - b.start);
        }
    }

    // For summaries (or cross-lingual queries where English terms miss non-English ASR), sample evenly across the video.
    if (chosen.length === 0) {
        const targetSlots = Math.min(8, windows.length);
        const step = Math.max(1, Math.floor(windows.length / targetSlots));
        for (let i = 0; i < windows.length && chosen.length < targetSlots; i += step) {
            chosen.push(windows[i]);
        }
    }

    const parts = [];
    const citations = [];
    let used = 0;
    for (const w of chosen) {
        const block = `[Transcript ${formatVideoTimestamp(w.start)}-${formatVideoTimestamp(w.end)}]\n${w.text.slice(0, 420)}`;
        if (used + block.length > maxChars && parts.length > 0) break;
        parts.push(block);
        used += block.length + 2;
        citations.push({
            source_id: `video:${videoId}:${Math.round(w.start)}`,
            text: w.text.slice(0, 180),
            metadata: {
                source_type: 'video',
                video_id: String(videoId),
                start_timestamp: w.start,
                end_timestamp: w.end
            }
        });
    }

    return {
        contextText: parts.join('\n\n'),
        citations
    };
};

const parseFloats = (str = '') => (str.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);

const buildVerifiedCalculationHint = (rawText = '', mcqOptions = []) => {
    const normalized = String(rawText || '').replace(/-\s+(\d)/g, '-$1');

    // Pattern A: 2-layer sigmoid MLP with bias column 0 = 1 (W1: 2x4, W2: 1x3, input {x1, x2, x3}).
    const w2Match = normalized.match(/W2\s*=\s*\[([^\]]+)\]/i);
    const w1BlockMatch = normalized
        .replace(/W2\s*=\s*\[[^\]]+\]/gi, '')
        .match(/W1\s*=([\s\S]{1,120}?)(?:\n\s*[A-Za-z]|$)/i);
    const inputMatch = normalized.match(/\{([^}]*x[^}]*)\}/i);

    if (w2Match && w1BlockMatch && inputMatch) {
        const w1Nums = parseFloats(w1BlockMatch[1]);
        const w2Nums = parseFloats(w2Match[1]);
        const xEquals = [...inputMatch[1].matchAll(/=\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));

        if (w1Nums.length === 8 && w2Nums.length === 3 && xEquals.length === 3) {
            const sigmoid = (z) => 1 / (1 + Math.exp(-z));
            const round4 = (n) => Number(n.toFixed(4));
            const xAug = [1, xEquals[0], xEquals[1], xEquals[2]];
            const w1Rows = [w1Nums.slice(0, 4), w1Nums.slice(4, 8)];
            const z1 = w1Rows.map((row) => row.reduce((acc, w, idx) => acc + w * xAug[idx], 0));
            const a = z1.map(sigmoid);
            const hAug = [1, a[0], a[1]];
            const z2 = w2Nums.reduce((acc, w, idx) => acc + w * hAug[idx], 0);
            const y = sigmoid(z2);

            const lines = [
                '[Verified Reference Arithmetic]:',
                `- x_aug (bias=1, x1, x2, x3) = [${xAug.join(', ')}]`,
                `- W_1 = [[${w1Rows[0].join(', ')}], [${w1Rows[1].join(', ')}]]`,
                `- z_1 = W_1 · x_aug = [${z1.map(round4).join(', ')}]`,
                `- a = σ(z_1) = [a_1 = ${round4(a[0])}, a_2 = ${round4(a[1])}]`,
                `- h_aug = [1, a_1, a_2] = [1, ${round4(a[0])}, ${round4(a[1])}]`,
                `- W_2 = [${w2Nums.join(', ')}]`,
                `- z_2 = W_2 · h_aug = ${round4(z2)}, y = σ(z_2) = ${round4(y)}`
            ];

            const tMatch = normalized.match(/\bt\s*=\s*(-?\d+(?:\.\d+)?)/i);
            const lrMatch = normalized.match(/(?:learning rate\s*[nη]?|[nη])\s*=\s*(-?\d+(?:\.\d+)?)/i);
            if (tMatch && lrMatch) {
                const t = Number(tMatch[1]);
                const lr = Number(lrMatch[1]);
                const delta2 = (y - t) * y * (1 - y);
                const negStep = hAug.map((hi) => -lr * delta2 * hi);
                const w2New = w2Nums.map((w, idx) => w + negStep[idx]);
                lines.push(
                    `- δ_2 = (y - t) · y · (1 - y) = (${round4(y)} - ${t}) · ${round4(y)} · ${round4(1 - y)} = ${round4(delta2)}`,
                    `- Update step: -${lr} · (${round4(delta2)}) · h_aug = [${negStep.map(round4).join(', ')}]`,
                    `- W_2^(new) = W_2 + [${negStep.map(round4).join(', ')}] = [${w2New.map(round4).join(', ')}] (so w_2 = ${round4(w2New[2])})`
                );
            }
            return lines.join('\n');
        }
    }

    // Pattern B: Single-neuron threshold logic gate MCQ (`f(y)=0 for y < T, f(y)=1 for y >= T`).
    const threshMatch = normalized.match(/y\s*>=\s*(-?\d+(?:\.\d+)?)/i);
    const gateMatch = normalized.match(/(?:^|[^A-Z])(NAND|NOR|AND|OR)(?=[^A-Z]|$)/);
    const optionSource = [...(mcqOptions || []), ...normalized.split('\n')].join('\n');
    const optMatches = [...optionSource.matchAll(
        /([a-d])\.?\s*Bias\s*=\s*(-?\d+(?:\.\d+)?)\s*,\s*w1\s*=\s*(-?\d+(?:\.\d+)?)\s*,\s*w2\s*=\s*(-?\d+(?:\.\d+)?)/gi
    )];
    if (threshMatch && gateMatch && optMatches.length >= 2) {
        const threshold = Number(threshMatch[1]);
        const gate = gateMatch[1].toUpperCase();
        const inputs = [[0, 0], [0, 1], [1, 0], [1, 1]];
        const expectedFn = {
            AND: (x1, x2) => (x1 & x2),
            OR: (x1, x2) => (x1 | x2),
            NAND: (x1, x2) => ((x1 & x2) ? 0 : 1),
            NOR: (x1, x2) => ((x1 | x2) ? 0 : 1)
        }[gate];

        const checks = optMatches.map((m) => {
            const letter = m[1].toLowerCase();
            const bias = Number(m[2]);
            const w1 = Number(m[3]);
            const w2 = Number(m[4]);
            const rows = inputs.map(([x1, x2]) => {
                const y = bias + w1 * x1 + w2 * x2;
                const pred = y >= threshold ? 1 : 0;
                return { x1, x2, y, pred, want: expectedFn(x1, x2) };
            });
            const ok = rows.every((r) => r.pred === r.want);
            const summary = rows
                .map((r) => `(${r.x1},${r.x2})->y=${r.y}=>f=${r.pred} (want ${r.want}: ${r.pred === r.want ? 'MATCH' : 'FAIL'})`)
                .join('; ');
            return `- Option ${letter} (Bias=${bias}, w1=${w1}, w2=${w2}): ${summary} => ${ok ? `CORRECT OPTION (${gate})` : `INVALID (${gate})`}`;
        });
        return `[Verified Option Truth-Table Check (threshold y >= ${threshold})]:\n${checks.join('\n')}`;
    }

    return '';
};

const formatAssignmentQuestionBlock = (q, fallbackIndex = 0) => {
    const label = q.questionNumber || `Q${fallbackIndex + 1}`;
    const cleanedText = formatExtractedQuestionText(q.text, {
        hasImages: Array.isArray(q.imageUrls) && q.imageUrls.length > 0
    });
    let text = `### ${label} (${q.type || 'task'}):\n${cleanedText}`;
    if (q.mcqOptions && q.mcqOptions.length) {
        text += `\nOptions:\n${q.mcqOptions.map((opt) => `  ${opt}`).join('\n')}`;
    }
    const calcHint = buildVerifiedCalculationHint(cleanedText, q.mcqOptions);
    if (calcHint) {
        text += `\n\n${calcHint}`;
    }
    return { label, text };
};

const buildAssignmentQuery = (messageContent, assignment, questions, singleQuestionMode = false) => {
    const sections = [
        `Student Request: ${messageContent}`,
        `Assignment Title: "${assignment.title}"`
    ];

    if (questions.length > 0) {
        const formattedQuestions = questions
            .map((q, idx) => formatAssignmentQuestionBlock(q, idx).text)
            .join('\n\n');
        sections.push(`Assignment Questions to Solve:\n${formattedQuestions}`);
        if (singleQuestionMode) {
            const { label } = formatAssignmentQuestionBlock(questions[0], 0);
            sections.push(
                `Solve ONLY ${label} clearly, concisely, and accurately. Start directly with "### ${label}", use supporting concepts from the Reference Course Materials if relevant, and state the final answer cleanly without repeating unrelated notes.`
            );
        } else {
            sections.push('Solve each question listed above clearly and step-by-step (### Q1, ### Q2, ...). Do NOT summarize the reference notes on their own.');
        }
    } else {
        if (assignment.instructions && assignment.instructions.trim()) {
            sections.push(`Instructions:\n${assignment.instructions.trim()}`);
        }
        if (assignment.extractedText && assignment.extractedText.trim()) {
            const clippedDoc = assignment.extractedText.trim().slice(0, 6000);
            sections.push(`Assignment Questions to Solve (from Document):\n${clippedDoc}`);
        }
        sections.push('Solve each question listed above clearly and step-by-step (### Q1, ### Q2, ...). Do NOT summarize the reference notes on their own.');
    }

    return sections.join('\n\n');
};

const consumeSseStream = (stream, { onToken, onSources, onError }) => new Promise((resolve, reject) => {
    let buffer = '';

    const handleLine = (rawLine) => {
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('data: ')) return;
        const dataStr = trimmed.slice(6).trim();
        if (!dataStr || dataStr === '[DONE]') return;

        try {
            const dataObj = JSON.parse(dataStr);
            if (dataObj.type === 'token' && dataObj.content) {
                onToken(dataObj.content);
            } else if (dataObj.type === 'sources' && Array.isArray(dataObj.sources)) {
                onSources(dataObj.sources);
            } else if (dataObj.type === 'error' && onError) {
                onError(dataObj.content || 'AI stream error');
            }
        } catch {
            // Ignore partial JSON frames across chunk boundaries
        }
    };

    stream.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
            handleLine(line);
        }
    });

    stream.on('end', () => {
        if (buffer.trim()) handleLine(buffer);
        resolve();
    });

    stream.on('error', reject);
});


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
    let assignment = await Assignment.findById(referenceId);
    let assignmentService = null;
    let effectiveQuestions = [];

    let queryForAI = messageContent;
    let teacherMaterialContext = '';
    let fallbackVideoCitations = [];
    if (assignment) {
        assignmentService = await import('../assignment/assignment.service.js');
        assignment = await assignmentService.ensureAssignmentExtracted(assignment, userId);

        filters.subjectId = assignment.subjectId.toString();

        const requestedNums = [...messageContent.matchAll(/\bq\s*\.?\s*(\d+)\b|\bquestion\s+(\d+)\b/gi)]
            .map((m) => `Q${m[1] || m[2]}`);

        const allQuestions = Array.isArray(assignment.questions) ? assignment.questions : [];
        const targetQuestions = requestedNums.length > 0
            ? allQuestions.filter((q) => requestedNums.includes(String(q.questionNumber || '').toUpperCase()))
            : allQuestions;
        effectiveQuestions = targetQuestions.length > 0 ? targetQuestions : allQuestions;

        // Multi-question assignments are solved sequentially below so each question receives
        // focused teacher materials and never truncates mid-assignment on local models.
        if (videoId || effectiveQuestions.length <= 1) {
            queryForAI = buildAssignmentQuery(messageContent, assignment, effectiveQuestions, effectiveQuestions.length === 1);

            const searchQuery = [
                messageContent,
                ...effectiveQuestions.map(q => q.text),
                effectiveQuestions.length === 0 ? (assignment.extractedText || '') : '',
                assignment.title
            ].join(' ');
            const matched = await assignmentService.searchTeacherMaterialsForAssignment(
                assignment,
                userId,
                searchQuery
            );
            teacherMaterialContext = matched.contextText || '';
        }
    } else {
        filters.lectureId = referenceId.toString();
    }

    if (videoId) {
        filters.videoId = videoId.toString();
        delete filters.lectureId;
    }

    if (videoId || !assignment) {
        try {
            const targetVideoId = (videoId || referenceId).toString();
            const { Video } = await import('../video/video.model.js');
            const videoDoc = await Video.findById(targetVideoId);
            if (videoDoc) {
                filters.videoId = targetVideoId;
                delete filters.lectureId;
                const videoService = await import('../video/video.service.js');
                let segments = await videoService.getTranscript(videoDoc._id);
                if (segments.length === 0 && videoDoc.type === 'youtube' && videoDoc.url) {
                    segments = await videoService.ensureYoutubeTranscript(videoDoc);
                }
                const built = buildVideoTranscriptContext(segments, messageContent, targetVideoId);
                if (built.contextText) {
                    teacherMaterialContext = built.contextText;
                    fallbackVideoCitations = built.citations;
                }
            }
        } catch (videoCtxErr) {
            logger.warn({ errMessage: videoCtxErr.message }, 'Video transcript context lookup skipped');
        }
    }

    if (assignment && !videoId && effectiveQuestions.length > 1) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.write(': keepalive\n\n');

        let clientClosed = false;
        res.on('close', () => {
            clientClosed = true;
        });

        let assistantContent = '';
        const citations = [];
        const seenCitationKeys = new Set();
        const addCitation = (src) => {
            const key = src?.source_id
                || `${src?.metadata?.lectureId || src?.metadata?.title || ''}:${src?.metadata?.chunkIndex ?? ''}:${(src?.text || '').slice(0, 80)}`;
            if (!seenCitationKeys.has(key)) {
                seenCitationKeys.add(key);
                citations.push(src);
            }
        };

        try {
            const boundedHistory = previousMessages.slice(-2).map((m) => ({
                role: m.role,
                content: String(m.content || '').slice(0, 600)
            }));

            for (let i = 0; i < effectiveQuestions.length; i += 1) {
                if (clientClosed || res.writableEnded || res.destroyed) break;

                const q = effectiveQuestions[i];
                const { label } = formatAssignmentQuestionBlock(q, i);
                const matched = await assignmentService.searchTeacherMaterialsForAssignment(
                    assignment,
                    userId,
                    `${label} ${q.text} ${assignment.title}`,
                    { maxContextChars: 1400 }
                );

                for (const src of matched.matchedSources || []) {
                    addCitation({
                        source_id: `${src.lectureId}:${src.chunkIndex}`,
                        text: `Teacher Material: ${src.title}`,
                        metadata: { title: src.title, lectureId: src.lectureId, chunkIndex: src.chunkIndex }
                    });
                }

                if (i > 0 && assistantContent.trim() && !res.writableEnded) {
                    const separator = '\n\n---\n\n';
                    assistantContent += separator;
                    res.write(`data: ${JSON.stringify({ type: 'token', content: separator })}\n\n`);
                }

                const isMcq = String(q.type || '').toLowerCase() === 'mcq'
                    || (Array.isArray(q.mcqOptions) && q.mcqOptions.length > 0);
                const perQuestionMaxTokens = isMcq ? 1100 : 1400;
                const perQuestionPayload = {
                    query: buildAssignmentQuery(messageContent, assignment, [q], true),
                    filters,
                    sessionId: conversation._id.toString(),
                    stream: true,
                    history: boundedHistory,
                    maxTokens: perQuestionMaxTokens,
                    ...(matched.contextText ? { context: matched.contextText } : {})
                };

                const aiResponse = await aiClient.stream('/api/v1/chat/stream', perQuestionPayload);
                let streamErrorMsg = '';
                await consumeSseStream(aiResponse.data, {
                    onToken: (tokenText) => {
                        assistantContent += tokenText;
                        if (!clientClosed && !res.writableEnded) {
                            res.write(`data: ${JSON.stringify({ type: 'token', content: tokenText })}\n\n`);
                        }
                    },
                    onSources: (sourcesList) => {
                        for (const src of sourcesList) addCitation(src);
                    },
                    onError: (errMsg) => {
                        streamErrorMsg = errMsg;
                    }
                });
                if (streamErrorMsg) {
                    throw new Error(streamErrorMsg);
                }
            }

            if (!clientClosed && !res.writableEnded) {
                if (citations.length > 0) {
                    res.write(`data: ${JSON.stringify({ type: 'sources', sources: citations })}\n\n`);
                }
                res.write('data: [DONE]\n\n');
            }

            if (assistantContent && assistantContent.trim()) {
                conversation.messages.push({
                    role: 'assistant',
                    content: assistantContent.trim(),
                    citations
                });
                await conversation.save();
            } else {
                logger.warn('AI stream completed without generating content; not saving empty assistant response');
            }
        } catch (error) {
            logger.error({ err: error }, 'Failed during sequential assignment solve stream');
            if (!clientClosed && !res.writableEnded) {
                res.write(`data: ${JSON.stringify({ type: 'error', content: 'AI Service disconnected' })}\n\n`);
            }
        } finally {
            if (!res.writableEnded) res.end();
        }
        return;
    }

    const boundedChatHistory = (assignment
        ? previousMessages.slice(-2)
        : previousMessages.slice(-6)
    ).map((m) => ({
        role: m.role,
        content: String(m.content || '').slice(0, 500)
    }));

    const aiPayload = {
        query: queryForAI,
        filters,
        sessionId: conversation._id.toString(),
        stream: true,
        history: boundedChatHistory,
        ...(teacherMaterialContext ? { context: teacherMaterialContext } : {})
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
        if (fallbackVideoCitations.length > 0) {
            res.write(`data: ${JSON.stringify({ type: 'sources', sources: fallbackVideoCitations })}\n\n`);
        }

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
                const finalCitations = citations.length > 0 ? citations : fallbackVideoCitations;
                if (assistantContent && assistantContent.trim()) {
                    conversation.messages.push({
                        role: 'assistant',
                        content: assistantContent.trim(),
                        citations: finalCitations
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
