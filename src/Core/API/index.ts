/* eslint-disable @typescript-eslint/no-explicit-any */
import { SdkStateManager } from '../SdkState';

export class NotiflyAPI {
    private static readonly MAX_RETRY_COUNT = 3;

    static async call(url: string, method: 'GET' | 'POST', body?: any, redirect?: RequestRedirect) {
        return await this._call(url, method, body, redirect);
    }

    private static async _call(
        url: string,
        method: 'GET' | 'POST',
        body?: any,
        redirect?: RequestRedirect,
        retryCount = 0,
        keepalive = true
    ): Promise<any> {
        const request: RequestInit = {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Notifly-SDK-Version': `notifly/js/${SdkStateManager.getSdkVersion()}`,
            },
            keepalive,
        };
        if (body) {
            request.body = JSON.stringify(body);
        }
        if (redirect) {
            request.redirect = redirect;
        }

        let response: Response;
        try {
            response = await fetch(url, request);
        } catch (error) {
            // Keepalive quota failures surface as TypeError, without a distinct error code.
            const canRetryWithoutKeepalive =
                method === 'POST' && keepalive && error instanceof TypeError && navigator.onLine !== false;
            if (canRetryWithoutKeepalive && retryCount < this.MAX_RETRY_COUNT) {
                return await this._call(url, method, body, redirect, retryCount + 1, false);
            }
            throw error;
        }

        if (response.ok) {
            return await response.json();
        } else {
            if (retryCount < this.MAX_RETRY_COUNT) {
                return await this._call(url, method, body, redirect, retryCount + 1, keepalive);
            } else {
                throw new Error(response.statusText);
            }
        }
    }
}
