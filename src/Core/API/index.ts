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
        retryCount = 0
    ): Promise<any> {
        const request: RequestInit = {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Notifly-SDK-Version': `notifly/js/${SdkStateManager.getSdkVersion()}`,
            },
            keepalive: retryCount === 0,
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
            if (method === 'POST' && request.keepalive && error instanceof TypeError) {
                return await this._call(url, method, body, redirect, retryCount + 1);
            }
            throw error;
        }
        if (response.ok) {
            return await response.json();
        } else {
            if (retryCount < this.MAX_RETRY_COUNT) {
                return await this._call(url, method, body, redirect, retryCount + 1);
            } else {
                throw new Error(response.statusText);
            }
        }
    }
}
