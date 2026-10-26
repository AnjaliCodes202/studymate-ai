// Where the backend is, stated once (technical debt FE-4).
//
// Six files hardcoded `http://localhost:5000` and a seventh read
// `VITE_API_URL`, so the frontend had three different ideas of where the API
// was. Vite inlines environment values at **build time**, which made a build for
// any host other than localhost impossible rather than merely inconvenient --
// this is the file that has to change before the frontend can be deployed
// anywhere.
//
// Two things are needed and they are not the same:
//
//   API_BASE_URL     the API root, including `/api/v1`   -> /api/v1/lectures/...
//   BACKEND_ORIGIN   the server root, without it      -> /uploads/...
//
// The second is derived from the first rather than configured separately, so
// there is still only one setting to get right. `/uploads` is served by the
// gateway outside the `/api/v1` prefix (SEC-2), which is why it cannot share the
// API base.

// `import.meta.env` exists in Vite and not in plain Node. Tolerating its absence
// is what lets these modules be imported by the verification suites at all --
// before FE-4, `chat.service.js` threw on import and had to be excluded from
// `test_service_clients.js` for exactly this reason.
const viteEnv = import.meta.env ?? {};

const DEFAULT_API_URL = 'http://localhost:5000/api/v1';

/** The API root. Keeps the `/api/v1` suffix `VITE_API_URL` has always included. */
export const API_BASE_URL = String(viteEnv.VITE_API_URL || DEFAULT_API_URL)
    .replace(/\/+$/, '');

/**
 * The gateway's origin, for paths served outside the `/api/v1` prefix.
 *
 * Derived by removing a trailing `/api/v1`, so one configured value covers both.
 * A `VITE_API_URL` that does not end in `/api/v1` is left alone rather than
 * guessed at.
 */
export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api(\/v1)?$/, '');

/**
 * Resolves a stored file path against the backend.
 *
 * Records hold `/uploads/<filename>`; anything already absolute is returned
 * untouched, which is what keeps an external URL working if one is ever stored.
 */
export const resolveUploadUrl = (storedPath) => {
    if (typeof storedPath !== 'string') return storedPath;
    if (storedPath.startsWith('/')) return `${BACKEND_ORIGIN}${storedPath}`;
    // Rewrite internal Docker network URLs to the external backend origin
    if (storedPath.startsWith('http://api:5000')) return storedPath.replace('http://api:5000', BACKEND_ORIGIN);
    return storedPath;
};
