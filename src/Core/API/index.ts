/* eslint-disable @typescript-eslint/no-explicit-any */
import { SdkStateManager } from '../SdkState';

export class NotiflyAPI {
    private static readonly MAX_RETRY_COUNT = 3;

    static async call(url: string, method: 'GET' | 'POST', body?: any, redirect?: RequestRedirect) {
        let request: RequestInit = {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Notifly-SDK-Version': `notifly/js/${SdkStateManager.getSdkVersion()}`,
            },
            keepalive: true,
        };
        if (body) {
            request.body = JSON.stringify(body);
        }
        if (redirect) {
            request.redirect = redirect;
        }

        let httpRetryCount = 0;
        for (;;) {
            let response: Response;
            try {
                response = await fetch(url, request);
            } catch (error) {
                if (method !== 'POST' || !request.keepalive || !(error instanceof TypeError)) {
                    throw error;
                }
                // Browsers reject keepalive uploads when the shared payload budget is exhausted.
                request = { ...request, keepalive: false };
                continue;
            }

            if (response.ok) {
                return await response.json();
            }
            if (httpRetryCount >= this.MAX_RETRY_COUNT) {
                throw new Error(response.statusText);
            }
            httpRetryCount++;
        }
    }
}
