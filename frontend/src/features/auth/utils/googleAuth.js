/**
 * Opens Google's interactive "Choose an account" popup (`prompt: select_account`)
 * so every user explicitly picks their own Google account rather than silently
 * reusing or falling back to any hardcoded account.
 */
export const requestGoogleAccessToken = (clientId) =>
    new Promise((resolve, reject) => {
        const oauth2 = window.google?.accounts?.oauth2;
        if (!oauth2?.initTokenClient) {
            reject(
                new Error(
                    'Google Sign-In script did not load (check ad-blockers/Brave Shields) or register with email below.'
                )
            );
            return;
        }

        const tokenClient = oauth2.initTokenClient({
            client_id: clientId,
            scope: 'openid email profile',
            prompt: 'select_account',
            callback: (response) => {
                if (response?.access_token) {
                    resolve(response.access_token);
                } else if (response?.error) {
                    reject(
                        new Error(
                            response.error === 'access_denied'
                                ? 'Google sign-in was cancelled.'
                                : `Google sign-in failed (${response.error}).`
                        )
                    );
                } else {
                    reject(new Error('Could not complete Google sign-in.'));
                }
            },
            error_callback: (err) => {
                reject(
                    new Error(
                        err?.type === 'popup_closed'
                            ? 'Google sign-in popup was closed.'
                            : 'Google sign-in popup was blocked or cancelled.'
                    )
                );
            },
        });

        tokenClient.requestAccessToken({ prompt: 'select_account' });
    });
