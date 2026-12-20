import axios from 'axios';
import logger from '../../utils/logger.js';

// The single gateway -> AI service HTTP entry point (technical debt BE-2).
//
// Before BE-2 four mechanisms crossed this boundary: this client, direct axios
// in quiz and flashcard, a hardcoded axios call in the assignment worker, and a
// native `fetch` for summaries. Each had its own address, timeout and retry
// behaviour — so the same boundary had four reliability profiles and an address
// change meant editing six files.
//
// Everything now goes through here. Domain services no longer know the
// hostname, the timeout, or that HTTP is involved at all.

const DEFAULT_TIMEOUT_MS = 1800000; // 30 minutes, large documents take a long time to process.

const resolveAiServiceUrl = () => {
    if (process.env.AI_SERVICE_URL) return process.env.AI_SERVICE_URL;
    if (process.env.AI_SERVICE_HOST) {
        const host = process.env.AI_SERVICE_HOST.trim();
        return host.startsWith('http') ? host : `https://${host}`;
    }
    return 'http://127.0.0.1:8000';
};

const aiClient = axios.create({
    baseURL: resolveAiServiceUrl(),
    timeout: DEFAULT_TIMEOUT_MS
});

/**
 * Presents the shared gateway <-> AI service secret on every outbound request
 * (technical debt SEC-10).
 *
 * The AI service refused nothing before SEC-10, so this header is what makes it
 * refusable. The value is the same shared secret SEC-2 already uses in the
 * opposite direction — `AI_SERVICE_TOKEN` here, `GATEWAY_SERVICE_TOKEN` in the
 * AI service environment — because one trust boundary between one pair of
 * services needs one secret.
 *
 * It is read here rather than baked into `axios.create` so the configured value
 * is consulted per request, and it is set unconditionally so a caller cannot
 * supply its own `Authorization` through `options`. Nothing user-controlled
 * reaches this header: it comes from the environment and from nowhere else.
 *
 * **An unset token refuses the request rather than sending it bare.** The AI
 * service would answer 401 either way, but that 401 is indistinguishable from a
 * token mismatch, and a gateway started without the secret would otherwise emit
 * a stream of them with nothing naming the cause. This mirrors
 * `uploads.routes.js`, where an unset token disables the service path instead of
 * opening it.
 */
aiClient.interceptors.request.use((config) => {
    const token = process.env.AI_SERVICE_TOKEN;

    if (!token) {
        logger.error(
            { url: config.url },
            'AI_SERVICE_TOKEN is not configured; refusing to call the AI service unauthenticated'
        );
        // No `config` on this error, deliberately: the response interceptor
        // rejects an error without one immediately, so a misconfiguration is
        // never retried.
        return Promise.reject(new Error('The AI service credential is not configured.'));
    }

    config.headers.Authorization = `Bearer ${token}`;
    return config;
});

const MAX_RETRIES = 3;

// Connection-level failures. These mean the request never reached the service,
// so repeating it cannot duplicate work.
const RETRYABLE_CODES = new Set([
    'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE', 'ECONNABORTED'
]);

/**
 * Whether a failure is worth repeating.
 *
 * Retries a 5xx, which says the service failed rather than the request being
 * wrong, and a **recognised** connection failure. **Never retries a 4xx**: a
 * 400, 401, 403, 404 or 409 describes the request, and sending it again
 * produces the same answer three times more slowly. Before BE-2 this client
 * retried every error, including those.
 *
 * An error carrying neither a response nor a recognised code is **not**
 * retried. That branch previously read `|| error.code === undefined`, which
 * swept in request-setup failures, serialization errors and anything thrown by
 * an interceptor — none of which change on a second attempt. Retrying is now
 * opt-in by evidence rather than the default for the unknown.
 */
const isRetryable = (error) => {
    if (error.response) return error.response.status >= 500;
    return RETRYABLE_CODES.has(error.code);
};

aiClient.interceptors.response.use(
    (response) => response,
    async (error) => {
        const config = error.config;
        if (!config) return Promise.reject(error);

        // Two opt-outs, both deliberate:
        //
        //   retry: false      the caller owns retrying. The assignment worker
        //                     sets this because BullMQ already retries the job;
        //                     retrying here too would multiply 3 attempts into 9.
        //   responseType      a stream may already have delivered bytes to the
        //     === 'stream'    student, and reissuing it would restart the answer
        //                     mid-sentence.
        if (config.retry === false || config.responseType === 'stream') {
            return Promise.reject(error);
        }

        if (!isRetryable(error)) {
            return Promise.reject(error);
        }

        config.retryCount = (config.retryCount || 0) + 1;
        if (config.retryCount > MAX_RETRIES) {
            logger.error(
                { err: error, url: config.url },
                `AI Service request failed after ${MAX_RETRIES} retries`
            );
            return Promise.reject(error);
        }

        // Linear backoff: 1s, 2s, 3s. Named accurately — this was previously
        // commented as "exponential-ish", which it has never been.
        const delay = 1000 * config.retryCount;
        logger.warn(
            { url: config.url, attempt: config.retryCount },
            `AI Service request failed, retrying in ${delay}ms`
        );

        return new Promise((resolve) => {
            setTimeout(() => resolve(aiClient(config)), delay);
        });
    }
);

/**
 * Strips the service token from a failed request before the error escapes
 * (technical debt SEC-10).
 *
 * **This is not defensive tidying — it was measured.** With the header attached
 * and nothing removing it, `logger.error({ err: error }, ...)` writes the token
 * into the log, and so does `console.error(error)`. Probed against the installed
 * axios 1.16.1 and pino 9.14.0, a single failed request carried it in three
 * places at once:
 *
 *   error.config.headers.Authorization    the header as axios resolved it
 *   error.request._header / ._options     the raw block follow-redirects sent
 *   error.response.request                the same ClientRequest, reached again
 *
 * Five call sites log an AI-service error — this file, quiz, flashcard, chat and
 * the assignment worker — so scrubbing here rather than at each of them is both
 * smaller and the only version that covers a call site written later.
 *
 * Registered **after** the retry interceptor on purpose. Rejections run through
 * response interceptors in registration order, so by the time this sees an error
 * the retry decision is already made and no further attempt will read the
 * headers it is clearing. A retry re-enters the request interceptor above, which
 * sets the header again.
 *
 * `response.status`, `response.data`, `config.url` and `code` are all left
 * intact: nothing that makes a failure diagnosable is removed.
 */
aiClient.interceptors.response.use(undefined, (error) => {
    const headers = error?.config?.headers;
    if (headers) {
        // AxiosHeaders keeps its own store, so ask it to delete before falling
        // back to the plain property — a plain object reaches only the second.
        if (typeof headers.delete === 'function') headers.delete('Authorization');
        delete headers.Authorization;
        delete headers.authorization;
    }

    // The ClientRequest holds the literal bytes that went on the wire. Nothing
    // in the gateway reads it, and it cannot be redacted field by field.
    delete error?.request;
    delete error?.response?.request;

    return Promise.reject(error);
});

/**
 * Opens a streaming request and returns the raw axios response.
 *
 * `response.data` is a Node stream the caller pipes itself — chat proxies it to
 * the browser byte for byte, so nothing here parses or buffers it.
 *
 * **The shared timeout applies, and that is deliberate — it was measured.** This
 * originally set `timeout: 0`, reasoning that axios applies its timeout across
 * the whole response and would sever a long answer mid-token. That reasoning was
 * wrong. Probed against the installed axios 1.16.1 on Node 20:
 *
 *   - a 400ms timeout did **not** interrupt an established stream still emitting
 *     chunks 1.5s later — all ten arrived;
 *   - a 500ms timeout **did** abort a connection that accepted the socket and
 *     never sent headers, with ECONNABORTED at 534ms;
 *   - with `timeout: 0` that same dead connection hung indefinitely.
 *
 * So the timeout guards the connect and initial-response phase only. Disabling
 * it protected nothing and gave up the one thing it was doing, which is why the
 * shared default now applies here like everywhere else.
 *
 * **Never retried**, by the interceptor rule above.
 */
aiClient.stream = (path, body, options = {}) =>
    aiClient.post(path, body, {
        ...options,
        responseType: 'stream',
        retry: false
    });

export default aiClient;
