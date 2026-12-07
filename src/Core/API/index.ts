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
            keepalive: true,
        };
        if (body) {
            request.body = JSON.stringify(body);
        }
        if (redirect) {
            request.redirect = redirect;
        }

        return await this._call(url, request);
    }

    private static async _call(url: string, request: RequestInit, retryCount = 0): Promise<any> {
        let response: Response;
        try {
            response = await fetch(url, request);
        } catch (error) {
            // Keepalive quota failures surface as TypeError, without a distinct error code.
            const canRetryWithoutKeepalive =
                request.method === 'POST' &&
                request.keepalive &&
                error instanceof TypeError &&
                navigator.onLine !== false;
            if (canRetryWithoutKeepalive && retryCount < this.MAX_RETRY_COUNT) {
                return await this._call(url, { ...request, keepalive: false }, retryCount + 1);
            }
            throw error;
        }

        if (response.ok) {
            return await response.json();
        }
        if (retryCount >= this.MAX_RETRY_COUNT) {
            throw new Error(response.statusText);
        }
        return await this._call(url, request, retryCount + 1);
    }
}
