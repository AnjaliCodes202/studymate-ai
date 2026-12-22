import api from './api.js';

// FE-4: this read `import.meta.env` directly, which is why Node could not import
// this module and `test_service_clients.js` had to exclude it. The base now comes
// from apiConfig.js, which tolerates the absence of Vite.
import { API_BASE_URL as API_URL } from './apiConfig.js';

export const getConversationHistory = async (lectureId) => {
    try {
        // The user is identified by the session cookie, never by a client-supplied
        // id. Chat routes are behind `protect` and reject unauthenticated requests.
        const response = await api.get(`/chat/${lectureId}/history`);
        return response.data.data;
    } catch (error) {
        console.error('Error fetching chat history:', error);
        throw error;
    }
};

export const streamChat = async (lectureId, message, callbacks, extraPayload = {}) => {
    const { onChunk, onFinish, onError } = callbacks;

    try {
        const response = await fetch(`${API_URL}/chat/${lectureId}/stream`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            credentials: 'include',
            body: JSON.stringify({ message, ...extraPayload })
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let done = false;

        let assistantContent = '';
        let citations = [];
        let sseBuffer = '';

        while (!done) {
            const { value, done: readerDone } = await reader.read();
            done = readerDone;

            if (value) {
                sseBuffer += decoder.decode(value, { stream: true });
                const lines = sseBuffer.split('\n');
                sseBuffer = lines.pop() || '';

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (trimmed.startsWith('data: ')) {
                        const dataStr = trimmed.slice(6).trim();
                        if (dataStr === '[DONE]') {
                            continue;
                        }

                        let dataObj = null;
                        try {
                            dataObj = JSON.parse(dataStr);
                        } catch {
                            // Ignore partial JSON frames across chunk boundaries
                        }
                        if (dataObj) {
                            if (dataObj.type === 'token') {
                                assistantContent += dataObj.content || '';
                                onChunk({ content: assistantContent, citations });
                            } else if (dataObj.type === 'sources') {
                                citations = dataObj.sources || [];
                                onChunk({ content: assistantContent, citations });
                            } else if (dataObj.type === 'error') {
                                throw new Error(dataObj.content || 'AI Service error');
                            }
                        }
                    }
                }
            }
        }

        if (sseBuffer.trim().startsWith('data: ')) {
            const dataStr = sseBuffer.trim().slice(6).trim();
            if (dataStr !== '[DONE]') {
                let dataObj = null;
                try {
                    dataObj = JSON.parse(dataStr);
                } catch {
                    // Ignore incomplete trailing SSE frame
                }
                if (dataObj) {
                    if (dataObj.type === 'token') {
                        assistantContent += dataObj.content || '';
                    } else if (dataObj.type === 'sources') {
                        citations = dataObj.sources || [];
                    } else if (dataObj.type === 'error') {
                        throw new Error(dataObj.content || 'AI Service error');
                    }
                }
            }
        }
        
        onFinish({ content: assistantContent, citations });

    } catch (error) {
        console.error('Error in chat stream:', error);
        onError(error);
    }
};
