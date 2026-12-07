import { NotiflyAPI } from '../../src/Core/API';

describe('NotiflyAPI event upload', () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn();
    const url = 'https://example.test/records';
    const body = { records: [{ data: '{"id":"test-event"}' }] };
    const upload = () => NotiflyAPI.call(url, 'POST', body, 'follow');

    beforeEach(() => {
        global.fetch = fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
    });

    afterAll(() => {
        global.fetch = originalFetch;
    });

    test('sends a successful upload once with keepalive', async () => {
        await upload();
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ keepalive: true }));
    });

    test('retries the same serialized upload without keepalive after a network error', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

        await expect(upload()).resolves.toEqual({});
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const [, firstRequest] = fetchMock.mock.calls[0];
        expect(firstRequest).toMatchObject({ keepalive: true, body: JSON.stringify(body) });
        expect(fetchMock).toHaveBeenNthCalledWith(2, url, { ...firstRequest, keepalive: false });
    });

    test('propagates a second network error', async () => {
        const error = new TypeError('Network unavailable');
        fetchMock.mockRejectedValue(error);
        await expect(upload()).rejects.toBe(error);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    test('preserves keepalive on HTTP retries', async () => {
        fetchMock.mockResolvedValueOnce({ ok: false, statusText: 'Unavailable' });
        await expect(upload()).resolves.toEqual({});
        expect(fetchMock.mock.calls.map(([, request]) => request.keepalive)).toEqual([true, true]);
    });

    test('propagates offline failures without disabling keepalive', async () => {
        const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        try {
            const error = new TypeError('Failed to fetch');
            fetchMock.mockRejectedValue(error);
            await expect(upload()).rejects.toBe(error);
            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(fetchMock.mock.calls[0][1].keepalive).toBe(true);
        } finally {
            online.mockRestore();
        }
    });

    test('does not retry a network failure after exhausting the HTTP retry budget', async () => {
        const unavailable = { ok: false, statusText: 'Unavailable' };
        const error = new TypeError('Failed to fetch');
        fetchMock
            .mockResolvedValueOnce(unavailable)
            .mockResolvedValueOnce(unavailable)
            .mockResolvedValueOnce(unavailable);
        fetchMock.mockRejectedValueOnce(error);
        await expect(upload()).rejects.toBe(error);
        expect(fetchMock.mock.calls.map(([, request]) => request.keepalive)).toEqual([true, true, true, true]);
    });

    test('keeps the HTTP retry limit after switching to a regular request', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        fetchMock.mockResolvedValue({ ok: false, statusText: 'Unavailable' });
        await expect(upload()).rejects.toThrow('Unavailable');
        expect(fetchMock.mock.calls.map(([, request]) => request.keepalive)).toEqual([true, false, false, false]);
    });

    test('does not resend an upload when reading the response fails', async () => {
        const error = new TypeError('Unreadable response');
        fetchMock.mockResolvedValue({ ok: true, json: jest.fn().mockRejectedValue(error) });
        await expect(upload()).rejects.toBe(error);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('propagates GET network errors on the first attempt', async () => {
        const error = new TypeError('Failed to fetch');
        fetchMock.mockRejectedValue(error);
        await expect(NotiflyAPI.call(url, 'GET')).rejects.toBe(error);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
