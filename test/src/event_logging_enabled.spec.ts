import { SdkState } from '../../src/Core/SdkState';

const projectId = '0123456789abcdef0123456789abcdef';
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const uploads = () =>
    fetchMock.mock.calls
        .filter(([url]) => url === 'https://e.notifly.tech/records')
        .map(([, request]) => JSON.parse(JSON.parse(request.body).records[0].data));

async function loadSdk() {
    jest.resetModules();
    global.fetch = fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
    const { default: notifly } = await import('../../src');
    const { SdkStateManager } = await import('../../src/Core/SdkState');
    const { UserStateManager } = await import('../../src/Core/User/State');
    const { NotiflyStore, NotiflyStorageKeys } = await import('../../src/Core/Storage');
    const identity: Record<string, string> = {
        [NotiflyStorageKeys.PROJECT_ID]: projectId,
        [NotiflyStorageKeys.NOTIFLY_DEVICE_ID]: 'test-device',
    };
    jest.spyOn(NotiflyStore, 'getItems').mockImplementation(async (keys) => keys.map((key) => identity[key] ?? null));
    jest.spyOn(NotiflyStore, 'setItem').mockImplementation(async (key, value) => {
        identity[key] = value;
    });
    jest.spyOn(NotiflyStore, 'initialize').mockResolvedValue();
    const { SSEManager } = await import('../../src/Core/SSE/SSEManager');
    jest.spyOn(SSEManager, 'start').mockResolvedValue();
    return { notifly, SdkStateManager, UserStateManager };
}

afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = originalFetch;
});

test('keeps a pre-initialization setting through user changes and defaults to enabled on a new page', async () => {
    const { notifly, UserStateManager } = await loadSdk();
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
    notifly.setEventLoggingEnabled(false);
    const pending = notifly.trackEvent('before_init');
    await expect(notifly.initialize({ projectId })).resolves.toBe(true);
    await pending;
    await notifly.trackEvent('after_init');
    await notifly.setUserId('member');
    await expect(notifly.getUserId()).resolves.toBe('member');
    await notifly.trackEvent('session_start', { custom: 'private' });

    expect(UserStateManager.eventIntermediateCounts.map((row) => row.name)).toEqual([
        'notifly__session_start',
        'before_init',
        'after_init',
        'notifly__set_user_properties',
        'session_start',
    ]);
    expect(uploads()).toMatchObject([
        { name: 'session_start', is_internal_event: true },
        { name: 'set_user_properties', is_internal_event: true, external_user_id: 'member' },
    ]);
    expect(JSON.stringify(uploads())).not.toMatch(/private|before_init|after_init/);

    const nextPage = await loadSdk();
    await expect(nextPage.notifly.initialize({ projectId })).resolves.toBe(true);
    await nextPage.notifly.trackEvent('after_reload');
    expect(uploads().map((event) => event.name)).toEqual(['session_start', 'after_reload']);
});

test.each([false, true])('captures policy before dispatch when enabled at flush is %s', async (enabled) => {
    const { notifly, SdkStateManager, UserStateManager } = await loadSdk();
    SdkStateManager.state = SdkState.REFRESHING;
    const first = notifly.trackEvent('A');
    notifly.setEventLoggingEnabled(false);
    const second = notifly.trackEvent('B');
    notifly.setEventLoggingEnabled(true);
    const third = notifly.trackEvent('C');
    notifly.setEventLoggingEnabled(enabled);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(UserStateManager.eventIntermediateCounts).toEqual([]);

    SdkStateManager.state = SdkState.READY;
    await Promise.all([first, second, third]);
    expect(uploads().map((event) => event.name)).toEqual(['A', 'C']);
    expect(UserStateManager.eventIntermediateCounts).toMatchObject([
        { name: 'A', count: 1 },
        { name: 'B', count: 1 },
        { name: 'C', count: 1 },
    ]);
});

test('skips attempts for disabled events and preserves a previously accepted upload and its retry', async () => {
    const { notifly, SdkStateManager, UserStateManager } = await loadSdk();
    SdkStateManager.state = SdkState.READY;
    fetchMock.mockImplementationOnce(async () => {
        notifly.setEventLoggingEnabled(false);
        throw new TypeError('Failed to fetch');
    });

    notifly.setEventLoggingEnabled(false);
    await notifly.trackEvent('disabled');
    expect(fetchMock).not.toHaveBeenCalled();
    notifly.setEventLoggingEnabled(true);
    await notifly.trackEvent('retry');
    await notifly.trackEvent('still_disabled');
    notifly.setEventLoggingEnabled(true);
    await notifly.trackEvent('next');

    const records = uploads();
    expect(records.map((event) => event.name)).toEqual(['retry', 'retry', 'next']);
    expect(records[0].id).toEqual(records[1].id);
    expect(UserStateManager.eventIntermediateCounts).toMatchObject([
        { name: 'disabled', count: 1 },
        { name: 'retry', count: 1 },
        { name: 'still_disabled', count: 1 },
        { name: 'next', count: 1 },
    ]);
});
