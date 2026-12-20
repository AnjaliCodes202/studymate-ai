// Where this gateway is reachable from outside its own process.
//
// ARCH-2 introduced this for documents: the URL written onto a lecture or
// assignment record has to be absolute, because the AI service fetches the file
// over HTTP and a relative path would not resolve from another process, let
// alone another host. It used to be the literal `http://localhost:5000` written
// into the storage helper, which broke on any host or port change.
//
// ARCH-3 gave it a second caller. Video is stored as `/uploads/<filename>` and
// its absolute URL is built at job time rather than at upload time, so the
// worker needs the same value. It lives here rather than in either module
// because two copies of the default would be the ARCH-2 defect returning: the
// point of that item was that the address is configuration, stated once.

const DEFAULT_GATEWAY_URL = 'http://localhost:5000';

/**
 * The configured public origin, without a trailing slash.
 *
 * The default reproduces the pre-ARCH-2 literal exactly, so every record written
 * before that item still resolves and nothing needs migrating. Trailing slashes
 * are trimmed because `${base}/uploads/${name}` would otherwise double them.
 *
 * Read per call, not captured at import, so rotating the setting does not
 * require restarting the gateway.
 */
export const gatewayPublicUrl = () => {
    let base = process.env.GATEWAY_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || DEFAULT_GATEWAY_URL;
    while (base.endsWith('/')) base = base.slice(0, -1);
    return base;
};

/**
 * The absolute URL that serves a stored upload.
 *
 * Takes the bare filename, never a path: the caller is expected to have reduced
 * whatever it holds with `basename` first, and passing a path here would produce
 * a URL pointing outside `/uploads`.
 */
export const uploadUrlFor = (filename) => `${gatewayPublicUrl()}/uploads/${filename}`;
