/* eslint-disable @typescript-eslint/no-explicit-any */
import { SdkStateManager } from '../SdkState';

export class NotiflyAPI {
    private static readonly MAX_RETRY_COUNT = 3;

    static async call(url: string, method: 'GET' | 'POST', body?: any, redirect?: RequestRedirect) {
        const request: RequestInit = {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Notifly-SDK-Version': `notifly/js/${SdkStateManager.getSdkVersion()}`,
            },
        };
        if (body) {
            request.body = JSON.stringify(body);
        }
        if (redirect) {
            request.redirect = redirect;
        }

        for (let attempt = 0; ; attempt++) {
            const keepalive = attempt === 0;
            let response: Response;
            try {
                response = await fetch(url, { ...request, keepalive });
            } catch (error) {
                if (method !== 'POST' || !keepalive || !(error instanceof TypeError)) {
                    throw error;
                }
                // Browsers reject keepalive uploads when the shared payload budget is exhausted.
                continue;
            }

            if (response.ok) {
                return await response.json();
            }
            if (attempt >= this.MAX_RETRY_COUNT) {
                throw new Error(response.statusText);
            }
        }
    }
}
