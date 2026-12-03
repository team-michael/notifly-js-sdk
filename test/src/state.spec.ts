import { InWebMessageTemplateProps } from 'notifly-web-message-renderer';
import type { Campaign } from '../../src/Core/Interfaces/Campaign';

import { UserStateManager } from '../../src/Core/User/State';
import { WebMessageManager } from '../../src/Core/WebMessages/Manager';
import { WebMessageScheduler } from '../../src/Core/WebMessages/Scheduler';

jest.mock('../../src/Core/Storage', () => ({
    ...jest.requireActual('../../src/Core/Storage'),
    NotiflyStore: {
        ensureInitialized: jest.fn(),
        getItems: jest.fn(),
        getItem: jest.fn(),
        setItems: jest.fn(),
        setItem: jest.fn(),
        removeItems: jest.fn(),
        removeItem: jest.fn(),
    },
}));

jest.useFakeTimers().setSystemTime(new Date('2023-05-31'));

const makeEventCountCampaign = (expectedCount: number, countedEvent = 'test_event', days?: number): Campaign => ({
    id: `event-count-${expectedCount}`,
    status: 1,
    channel: 'in-web-message',
    updated_at: '2023-05-30T00:00:00.000Z',
    starts: [1685400000],
    end: null,
    message: {
        html_url: '',
        modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
    },
    triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test_event' }]],
    segment_type: 'condition',
    segment_info: {
        groups: [
            {
                conditions: [
                    {
                        unit: 'event',
                        event: countedEvent,
                        event_condition_type: days === undefined ? 'count X' : 'count X in Y days',
                        secondary_value: days,
                        operator: '=',
                        value: expectedCount,
                    },
                ],
                condition_operator: null,
            },
        ],
        group_operator: null,
    },
    delay: 0,
});

describe('updateEventIntermediateCounts', () => {
    beforeEach(() => {
        UserStateManager.eventIntermediateCounts = [];
    });

    test('should update the count of an existing row', () => {
        UserStateManager.eventIntermediateCounts = [
            { dt: '2023-05-26', name: 'Event A', count: 3, event_params: {} },
            { dt: '2023-05-26', name: 'Event B', count: 5, event_params: {} },
        ];

        UserStateManager.updateEventCounts('Event A', {});

        const eventIntermediateCounts = UserStateManager.eventIntermediateCounts;
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].count === 4);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].dt === '2023-05-26');
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event B')[0].count === 5);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event B')[0].dt === '2023-05-26');
    });

    test('should add a new entry when no existing row is found', () => {
        UserStateManager.eventIntermediateCounts = [
            { dt: '2023-05-26', name: 'Event A', count: 4, event_params: {} },
            { dt: '2023-05-26', name: 'Event B', count: 5, event_params: {} },
        ];

        UserStateManager.updateEventCounts('Event C', {});

        const eventIntermediateCounts = UserStateManager.eventIntermediateCounts;
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].count === 4);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].dt === '2023-05-26');
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event B')[0].count === 5);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event B')[0].dt === '2023-05-26');
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event C')[0].count === 1);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event C')[0].dt === '2023-05-26');
    });

    test('should create a new entry when the array is empty', () => {
        UserStateManager.updateEventCounts('Event A', {});

        const eventIntermediateCounts = UserStateManager.eventIntermediateCounts;
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].count === 1);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].dt === '2023-05-26');
    });

    test('should increase the count of an existing row', () => {
        UserStateManager.eventIntermediateCounts = [{ dt: '2023-05-26', name: 'Event A', count: 2, event_params: {} }];

        UserStateManager.updateEventCounts('Event A', {});

        const eventIntermediateCounts = UserStateManager.eventIntermediateCounts;
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].count === 3);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].dt === '2023-05-26');
    });

    test('should not modify the array when the event name does not match an existing row', () => {
        UserStateManager.eventIntermediateCounts = [{ dt: '2023-05-26', name: 'Event A', count: 2, event_params: {} }];

        UserStateManager.updateEventCounts('Event B', {});

        const eventIntermediateCounts = UserStateManager.eventIntermediateCounts;
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].count === 2);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event A')[0].dt === '2023-05-26');
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event B')[0].count === 1);
        expect(eventIntermediateCounts.filter((x) => x.name == 'Event B')[0].dt === '2023-05-26');
    });
});

describe('local event count evaluation order', () => {
    beforeEach(() => {
        UserStateManager.eventIntermediateCounts = [];
        UserStateManager.inWebMessageCampaigns = [];
    });

    afterEach(() => {
        jest.restoreAllMocks();
        UserStateManager.eventIntermediateCounts = [];
        UserStateManager.inWebMessageCampaigns = [];
    });

    test('should count a local event before evaluation when the document is complete', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = makeEventCountCampaign(1);
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', {}, null);

        expect(scheduleSpy).toHaveBeenCalledTimes(1);
        expect(scheduleSpy.mock.calls[0][0]).toBe(campaign);
        expect(UserStateManager.eventIntermediateCounts).toEqual([
            expect.objectContaining({ name: 'test_event', count: 1 }),
        ]);
    });

    test.each([false, true])('matches class parameters with trigger filters enabled = %s', (withFilter) => {
        class EventParams {
            constructor(readonly tier: string) {}
        }

        jest.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign: Campaign = {
            ...makeEventCountCampaign(1),
            triggering_event_filters: withFilter
                ? [[{ key: 'tier', operator: '=', value: 'gold', value_type: 'TEXT' }]]
                : undefined,
        };
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', new EventParams('gold'), null);

        expect(scheduleSpy.mock.calls.map(([scheduled]) => scheduled.id)).toEqual([campaign.id]);
    });

    test('should count one local event before deferred evaluation while the document is loading', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = makeEventCountCampaign(1);
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', {}, null);
        expect(UserStateManager.eventIntermediateCounts).toEqual([
            expect.objectContaining({ name: 'test_event', count: 1 }),
        ]);
        expect(scheduleSpy).not.toHaveBeenCalled();

        window.dispatchEvent(new Event('DOMContentLoaded'));

        expect(scheduleSpy).toHaveBeenCalledTimes(1);
        expect(scheduleSpy.mock.calls[0][0]).toBe(campaign);
    });

    test.each([5, 0])('skips an expired campaign and keeps the active one with delay %s', (delay) => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const eventTime = Date.now();
        const end = Math.floor(eventTime / 1000) + 1;
        const expiringCampaign = { ...makeEventCountCampaign(1), end };
        const activeCampaign = {
            ...makeEventCountCampaign(1),
            id: 'active-campaign',
            updated_at: '2023-05-29T00:00:00.000Z',
            delay,
        };
        UserStateManager.inWebMessageCampaigns = [expiringCampaign, activeCampaign];

        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', {}, null);
        expect(scheduleSpy).not.toHaveBeenCalled();

        jest.setSystemTime(end * 1000);
        window.dispatchEvent(new Event('DOMContentLoaded'));
        jest.setSystemTime(eventTime);

        expect(scheduleSpy.mock.calls.map(([campaign]) => campaign.id)).toEqual([activeCampaign.id]);
        expect(UserStateManager.eventIntermediateCounts).toEqual([
            expect.objectContaining({ name: 'test_event', count: 1 }),
        ]);
    });

    test.each(['removed', 'hidden'])('skips a campaign %s by user-state sync before DOM scheduling', (change) => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = { ...makeEventCountCampaign(1), re_eligible_condition: { unit: 'd', value: 1 } };
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', {}, null);
        expect(scheduleSpy).not.toHaveBeenCalled();

        if (change === 'removed') {
            UserStateManager.inWebMessageCampaigns = [];
        } else {
            UserStateManager.inWebMessageCampaigns = [{ ...campaign }];
            jest.replaceProperty(UserStateManager, 'userData', {
                ...UserStateManager.userData,
                campaign_hidden_until: { [campaign.id]: Math.floor(Date.now() / 1000) + 60 },
            });
        }
        window.dispatchEvent(new Event('DOMContentLoaded'));

        expect(scheduleSpy).not.toHaveBeenCalled();
        expect(UserStateManager.eventIntermediateCounts).toEqual([
            expect.objectContaining({ name: 'test_event', count: 1 }),
        ]);
    });

    test.each([false, true])('keeps only the matched campaign revision after a sync, revised = %s', (revised) => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = makeEventCountCampaign(1);
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', {}, null);
        const refreshed = { ...campaign, updated_at: revised ? '2023-05-31T00:00:00.000Z' : campaign.updated_at };
        UserStateManager.inWebMessageCampaigns = [refreshed];
        window.dispatchEvent(new Event('DOMContentLoaded'));

        if (revised) {
            expect(scheduleSpy).not.toHaveBeenCalled();
        } else {
            expect(scheduleSpy).toHaveBeenCalledTimes(1);
            expect(scheduleSpy.mock.calls[0][0]).toBe(refreshed);
        }
    });

    test('should preserve each event count while DOM scheduling is deferred', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const countOneCampaign = makeEventCountCampaign(1);
        const countTwoCampaign = makeEventCountCampaign(2);
        UserStateManager.inWebMessageCampaigns = [countOneCampaign, countTwoCampaign];

        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', {}, null);
        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', {}, null);

        expect(scheduleSpy).not.toHaveBeenCalled();
        window.dispatchEvent(new Event('DOMContentLoaded'));

        expect(scheduleSpy).toHaveBeenCalledTimes(2);
        expect(scheduleSpy.mock.calls[0][0]).toBe(countOneCampaign);
        expect(scheduleSpy.mock.calls[1][0]).toBe(countTwoCampaign);
    });

    test.each([false, true])('uses the event-time user properties with class parameters = %s', (withClass) => {
        class EventParams {
            readonly tier = 'gold';
        }

        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign: Campaign = {
            ...makeEventCountCampaign(1),
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                unit: 'user',
                                attribute: 'tier',
                                operator: '=',
                                valueType: 'TEXT',
                                useEventParamsAsConditionValue: true,
                                comparison_parameter: 'tier',
                                value: null,
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };
        UserStateManager.inWebMessageCampaigns = [campaign];
        jest.replaceProperty(UserStateManager, 'userData', {
            ...UserStateManager.userData,
            user_properties: { tier: 'gold' },
        });

        const eventParams = withClass ? new EventParams() : { tier: 'gold' };
        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', eventParams, null);
        UserStateManager.updateUserProperties({ tier: 'silver' });
        expect(scheduleSpy).not.toHaveBeenCalled();

        window.dispatchEvent(new Event('DOMContentLoaded'));

        expect(scheduleSpy).toHaveBeenCalledTimes(1);
        expect(scheduleSpy.mock.calls[0][0]).toBe(campaign);
    });

    test('counts the current server event once before evaluating the popup', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = makeEventCountCampaign(1);
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', {}, null);

        expect(scheduleSpy).toHaveBeenCalledTimes(1);
        expect(scheduleSpy.mock.calls[0][0]).toBe(campaign);
        expect(UserStateManager.eventIntermediateCounts).toEqual([
            expect.objectContaining({ name: 'test_event', count: 1 }),
        ]);
    });

    test('uses the same KST date for the current event and the count window', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
        jest.spyOn(Date, 'now')
            .mockReturnValueOnce(Date.parse('2023-05-31T14:59:59.999Z'))
            .mockReturnValue(Date.parse('2023-05-31T15:00:00.000Z'));
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = makeEventCountCampaign(1, 'test_event', 0);
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', {}, null);

        expect(UserStateManager.eventIntermediateCounts).toEqual([
            { dt: '2023-05-31', name: 'test_event', count: 1, event_params: {} },
        ]);
        expect(scheduleSpy).toHaveBeenCalledTimes(1);
        expect(scheduleSpy.mock.calls[0][0]).toBe(campaign);
    });

    test('counts zero for a configured event with no matching history rows', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const campaign = makeEventCountCampaign(0, 'unseen_event');
        UserStateManager.inWebMessageCampaigns = [campaign];

        WebMessageManager.updateEventCountsAndMaybeTriggerWebMessages('test_event', {}, null);

        expect(scheduleSpy).toHaveBeenCalledTimes(1);
        expect(scheduleSpy.mock.calls[0][0]).toBe(campaign);
    });

    test('keeps each server event count while DOM scheduling is deferred', () => {
        jest.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
        const scheduleSpy = jest.spyOn(WebMessageScheduler, 'scheduleInWebMessage').mockImplementation(() => undefined);
        const countOneCampaign = makeEventCountCampaign(1);
        const countTwoCampaign = makeEventCountCampaign(2);
        UserStateManager.inWebMessageCampaigns = [countOneCampaign, countTwoCampaign];

        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', {}, null);
        WebMessageManager.maybeTriggerWebMessagesAndUpdateEventCounts('test_event', {}, null);

        expect(scheduleSpy).not.toHaveBeenCalled();
        window.dispatchEvent(new Event('DOMContentLoaded'));

        expect(scheduleSpy).toHaveBeenCalledTimes(2);
        expect(scheduleSpy.mock.calls[0][0]).toBe(countOneCampaign);
        expect(scheduleSpy.mock.calls[1][0]).toBe(countTwoCampaign);
    });
});

describe('getCampaignsToSchedule', () => {
    const campaigns: Campaign[] = [
        {
            id: 'test-campaign-1',
            status: 1,
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'event1',
                    },
                ],
            ],
            channel: 'in-web-message',
            delay: 0,
            updated_at: '2021-07-09T03:06:40.000Z',
            starts: [1625800000],
            end: null,
            message: { html_url: '', modal_properties: { template_name: '' } as InWebMessageTemplateProps },
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
        },
        {
            id: 'test-campaign-2',
            status: 1,
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'event2',
                    },
                ],
            ],
            channel: 'in-web-message',
            delay: 10,
            updated_at: '2021-07-07T23:20:00.000Z',
            starts: [1685501200],
            end: null,
            message: { html_url: '', modal_properties: { template_name: '' } as InWebMessageTemplateProps },
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
        },
        {
            id: 'test-campaign-3',
            status: 2,
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'event1',
                    },
                ],
            ],
            channel: 'in-web-message',
            delay: 20,
            updated_at: '2021-07-10T06:53:20.000Z',
            starts: [1685511200],
            end: null,
            message: { html_url: '', modal_properties: { template_name: '' } as InWebMessageTemplateProps },
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
        },
        {
            id: 'test-campaign-4',
            status: 1,
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'event2',
                    },
                ],
            ],
            channel: 'in-web-message',
            delay: 5,
            updated_at: '2021-07-06T19:33:20.000Z',
            starts: [1685291200],
            end: 1685391200,
            message: { html_url: '', modal_properties: { template_name: '' } as InWebMessageTemplateProps },
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
        },
        {
            id: 'test-campaign-5',
            status: 1,
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'event1',
                    },
                ],
            ],
            channel: 'in-web-message',
            delay: 20,
            updated_at: '2021-07-07T23:20:00.000Z',
            starts: [1685891100],
            end: null,
            message: { html_url: '', modal_properties: { template_name: '' } as InWebMessageTemplateProps },
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
        },
    ];

    it('Test case 1: Valid event name with matching campaigns', () => {
        const result = WebMessageManager.getCampaignsToSchedule(campaigns, 'event1', {}, null);
        expect(result.map((campaign) => campaign.id).sort()).toEqual(['test-campaign-1']);
    });

    it('skips a condition campaign when its segment groups are missing', () => {
        const missingGroups = { ...campaigns[0], segment_info: { group_operator: null } };

        expect(WebMessageManager.getCampaignsToSchedule([missingGroups], 'event1', {}, null)).toEqual([]);
    });

    it('Test case 2: Valid event name with no matching campaigns', () => {
        const nonExistingEventName = 'event3';
        const result = WebMessageManager.getCampaignsToSchedule(campaigns, nonExistingEventName, {}, null);
        expect(result).toEqual([]);
    });
});

describe('checkCondition', () => {
    beforeEach(() => {
        UserStateManager.eventIntermediateCounts = [];
    });

    test('should correctly filter event based on provided triggering event filters - 1', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            triggering_event_filters: [
                [
                    {
                        key: 'test-key-1',
                        operator: '=',
                        value: 'test-value-1',
                        value_type: 'TEXT',
                    },
                    {
                        key: 'test-key-2',
                        operator: '=',
                        value: 'test-value-2',
                        value_type: 'TEXT',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            'test-key-1': 'test-value-1',
            'test-key-2': 'test-value-2',
        });

        expect(result).toBe(true);
    });

    test('should correctly filter event based on provided triggering event filters - 2', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            triggering_event_filters: [
                [
                    {
                        key: 'test-key-1',
                        operator: 'IS_NULL',
                    },
                    {
                        key: 'test-key-2',
                        operator: 'IS_NOT_NULL',
                    },
                ],
                [
                    {
                        key: 'test-key-3',
                        operator: '@>',
                        value: 'test-value-3',
                        value_type: 'TEXT',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [],
                group_operator: null,
            },
            delay: 0,
        };

        const result1 = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            'test-key-2': 'test-value-2',
        });
        const result2 = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            'test-key-1': 'test-value-1',
        });
        const result3 = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            'test-key-3': ['test-value-3'],
        });
        const result4 = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            'test-key-3': ['test-value'],
        });

        expect(result1).toBe(true);
        expect(result2).toBe(false);
        expect(result3).toBe(true);
        expect(result4).toBe(false);
    });

    test('should correctly apply specified triggering conditions', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: 'starts_with',
                        operand: 'fresh',
                    },
                    {
                        type: 'event_name',
                        operator: 'ends_with',
                        operand: 'juice',
                    },
                ],
                [
                    {
                        type: 'event_name',
                        operator: 'matches_regex',
                        operand: '^(orange|apple|banana).*$',
                    },
                ],
                [
                    {
                        type: 'event_name',
                        operator: 'contains',
                        operand: 'fruit',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [],
                group_operator: null,
            },
            delay: 0,
        };

        const result1 = WebMessageManager.isEventApplicableForCampaign(campaign, 'fresh_juice', {});
        const result2 = WebMessageManager.isEventApplicableForCampaign(campaign, 'apple_juice', {});
        const result3 = WebMessageManager.isEventApplicableForCampaign(campaign, 'banana_juice', {});
        const result4 = WebMessageManager.isEventApplicableForCampaign(campaign, 'orange_juice', {});
        const result5 = WebMessageManager.isEventApplicableForCampaign(campaign, 'fresh_fruit', {});
        const result6 = WebMessageManager.isEventApplicableForCampaign(campaign, 'strange_food', {});
        const result7 = WebMessageManager.isEventApplicableForCampaign(campaign, 'mustard', {});

        expect(result1).toBe(true);
        expect(result2).toBe(true);
        expect(result3).toBe(true);
        expect(result4).toBe(true);
        expect(result5).toBe(true);
        expect(result6).toBe(false);
        expect(result7).toBe(false);
    });

    test('should correctly apply specified triggering conditions - 2', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '!=',
                        operand: 'purchase',
                    },
                    {
                        type: 'event_name',
                        operator: 'does_not_match_regex',
                        operand: '^(buy|sell)$',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [],
                group_operator: null,
            },
            delay: 0,
        };

        const result1 = WebMessageManager.isEventApplicableForCampaign(campaign, 'purchase', {});
        const result2 = WebMessageManager.isEventApplicableForCampaign(campaign, 'buy', {});
        const result3 = WebMessageManager.isEventApplicableForCampaign(campaign, 'sell', {});
        const result4 = WebMessageManager.isEventApplicableForCampaign(campaign, 'rent', {});

        expect(result1).toBe(false);
        expect(result2).toBe(false);
        expect(result3).toBe(false);
        expect(result4).toBe(true);
    });

    test('should return false when invalid regex is given', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: 'matches_regex',
                        // Invalid regex
                        operand: '^(orange|apple|banana.*$',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [],
                group_operator: null,
            },
            delay: 0,
        };

        const result1 = WebMessageManager.isEventApplicableForCampaign(campaign, 'any', {});
        const result2 = WebMessageManager.isEventApplicableForCampaign(campaign, 'of', {});
        const result3 = WebMessageManager.isEventApplicableForCampaign(campaign, 'these', {});
        const result4 = WebMessageManager.isEventApplicableForCampaign(campaign, 'should', {});
        const result5 = WebMessageManager.isEventApplicableForCampaign(campaign, 'return', {});
        const result6 = WebMessageManager.isEventApplicableForCampaign(campaign, 'false', {});

        expect(result1).toBe(false);
        expect(result2).toBe(false);
        expect(result3).toBe(false);
        expect(result4).toBe(false);
        expect(result5).toBe(false);
        expect(result6).toBe(false);
    });

    test('should return false for non-condition segment type', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            updated_at: '2023-04-30T00:00:00.000Z',
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'some_other_type',
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(false);
    });

    test('matches when the segment has an explicit empty group list', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });

    test('should return false when no conditions are present', () => {
        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(false);
    });

    test('should return true for event count condition with matching count', () => {
        const currentDate = new Date();
        currentDate.setDate(currentDate.getDate() - 3);
        const formattedDate = currentDate.toISOString().split('T')[0];

        const eventIntermediateCounts = [
            { dt: formattedDate, name: 'Event A', count: 3, event_params: {} },
            { dt: formattedDate, name: 'Event B', count: 5, event_params: {} },
        ];
        UserStateManager.eventIntermediateCounts = eventIntermediateCounts;

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                event: 'Event A',
                                event_condition_type: 'count X',
                                operator: '>=',
                                secondary_value: 0,
                                unit: 'event',
                                value: 3,
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });

    test('should return false for event count condition with non-matching count', () => {
        const currentDate = new Date();
        currentDate.setDate(currentDate.getDate() - 1);
        const formattedDate = currentDate.toISOString().split('T')[0];

        const eventIntermediateCounts = [
            { dt: formattedDate, name: 'Event A', count: 3, event_params: {} },
            { dt: formattedDate, name: 'Event B', count: 5, event_params: {} },
        ];
        UserStateManager.eventIntermediateCounts = eventIntermediateCounts;

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                event: 'Event A',
                                event_condition_type: 'count X',
                                operator: '>=',
                                secondary_value: 0,
                                unit: 'event',
                                value: 5,
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(false);
    });

    test('should return false for event count condition with low count', () => {
        const currentDate = new Date();
        currentDate.setDate(currentDate.getDate() - 1);
        const formattedDate = currentDate.toISOString().split('T')[0];

        const eventIntermediateCounts = [
            { dt: formattedDate, name: 'Event A', count: 1, event_params: {} },
            { dt: formattedDate, name: 'Event B', count: 5, event_params: {} },
        ];
        UserStateManager.eventIntermediateCounts = eventIntermediateCounts;

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                event: 'Event A',
                                event_condition_type: 'count X in Y days',
                                operator: '>=',
                                secondary_value: 5,
                                unit: 'event',
                                value: 2,
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(false);
    });

    test('should return true for event count condition with high count', () => {
        const currentDate = new Date();
        currentDate.setDate(currentDate.getDate() - 3);
        const formattedDate = currentDate.toISOString().split('T')[0];

        const eventIntermediateCounts = [
            { dt: formattedDate, name: 'Event A', count: 10, event_params: {} },
            { dt: formattedDate, name: 'Event B', count: 5, event_params: {} },
        ];
        UserStateManager.eventIntermediateCounts = eventIntermediateCounts;

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                event: 'Event A',
                                event_condition_type: 'count X in Y days',
                                operator: '>=',
                                secondary_value: 5,
                                unit: 'event',
                                value: 2,
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
            delay: 0,
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });

    test('should return true for user property condition with matching value', () => {
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '>=',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });

    test('should return false for user property condition with non-matching value', () => {
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '<',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(false);
    });
    test('should return true for when one of two conditions are met (two conditions are in two separate groups)', () => {
        // Meets age condition but not country condition
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
                country: 'USA',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '>=',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: 'OR',
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });
    test('should return false for conditions in groups are all not satisfied', () => {
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
                country: 'USA',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '<',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'gender',
                                operator: '=',
                                unit: 'user',
                                value: 'female',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: 'OR',
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(false);
    });
    test('should return true for when group with multiple conditions is satisfied while other groups are not satisfied', () => {
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
                country: 'USA',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '>',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                            {
                                attribute: 'gender',
                                operator: '=',
                                unit: 'user',
                                value: 'male',
                                valueType: 'TEXT',
                            },
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'UK',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: 'AND',
                    },
                    {
                        conditions: [
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'gender',
                                operator: '=',
                                unit: 'user',
                                value: 'female',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: 'OR',
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });
    test('should return true for when group with single conditions is satisfied while other groups are not satisfied', () => {
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
                country: 'USA',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '=',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                            {
                                attribute: 'gender',
                                operator: '<>',
                                unit: 'user',
                                value: 'male',
                                valueType: 'TEXT',
                            },
                            {
                                attribute: 'country',
                                operator: '=',
                                unit: 'user',
                                value: 'UK',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: 'AND',
                    },
                    {
                        conditions: [
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'gender',
                                operator: '=',
                                unit: 'user',
                                value: 'male',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: 'OR',
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });
    test('test group mix with user condition and event condition', () => {
        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
                country: 'USA',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };
        const eventIntermediateCounts = [
            { dt: '2023-05-26', name: 'Event A', count: 3, event_params: {} },
            { dt: '2023-05-26', name: 'Event B', count: 5, event_params: {} },
        ];
        UserStateManager.eventIntermediateCounts = eventIntermediateCounts;

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '>',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                            {
                                event: 'Event A',
                                event_condition_type: 'count X',
                                operator: '>=',
                                secondary_value: 0,
                                unit: 'event',
                                value: 3,
                            },
                            {
                                attribute: 'country',
                                operator: '=',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: 'AND',
                    },
                    {
                        conditions: [
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'gender',
                                operator: '=',
                                unit: 'user',
                                value: 'female',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: 'OR',
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });
    test('test another group mix with user condition and event condition', () => {
        const currentDate = new Date();
        currentDate.setDate(currentDate.getDate() - 5);
        const formattedDate = currentDate.toISOString().split('T')[0];

        UserStateManager.userData = {
            user_properties: {
                age: 30,
                gender: 'male',
                country: 'USA',
            },
            sdk_type: 'js',
            sdk_version: '2.11.2',
            platform: 'web',
        };
        const eventIntermediateCounts = [
            { dt: formattedDate, name: 'Event A', count: 3, event_params: {} },
            { dt: formattedDate, name: 'Event B', count: 5, event_params: {} },
        ];
        UserStateManager.eventIntermediateCounts = eventIntermediateCounts;

        const campaign: Campaign = {
            id: 'test-id',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [
                [
                    {
                        type: 'event_name',
                        operator: '=',
                        operand: 'test-event',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '>',
                                unit: 'user',
                                value: 25,
                                valueType: 'INT',
                            },
                            {
                                event: 'Event A',
                                event_condition_type: 'count X in Y days',
                                operator: '=',
                                secondary_value: 7,
                                unit: 'event',
                                value: 3,
                            },
                            {
                                attribute: 'country',
                                operator: '=',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: 'AND',
                    },
                    {
                        conditions: [
                            {
                                attribute: 'country',
                                operator: '<>',
                                unit: 'user',
                                value: 'USA',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                    {
                        conditions: [
                            {
                                attribute: 'gender',
                                operator: '=',
                                unit: 'user',
                                value: 'female',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: 'OR',
            },
        };

        const result = WebMessageManager.isEntityOfSegment(campaign, {}, null);

        expect(result).toBe(true);
    });
});

describe('falsy value handling in user property conditions', () => {
    test('should correctly evaluate boolean false user property with <> operator', () => {
        UserStateManager.userData = {
            user_properties: {
                isCompany: false,
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-falsy-bool',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'isCompany',
                                operator: '<>',
                                unit: 'user',
                                value: true,
                                valueType: 'BOOL',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });

    test('should correctly evaluate boolean false user property with = operator', () => {
        UserStateManager.userData = {
            user_properties: {
                isCompany: false,
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-falsy-bool-eq',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'isCompany',
                                operator: '=',
                                unit: 'user',
                                value: false,
                                valueType: 'BOOL',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });

    test('should correctly evaluate numeric zero user property', () => {
        UserStateManager.userData = {
            user_properties: {
                score: 0,
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-falsy-zero',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'score',
                                operator: '=',
                                unit: 'user',
                                value: 0,
                                valueType: 'INT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });

    test('should correctly evaluate empty string user property', () => {
        UserStateManager.userData = {
            user_properties: {
                nickname: '',
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-falsy-empty-string',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'nickname',
                                operator: '<>',
                                unit: 'user',
                                value: 'admin',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });
});

describe('null user attribute with negative operators', () => {
    test('should return true for <> when user property is null', () => {
        UserStateManager.userData = {
            user_properties: {},
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-null-neq',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'subscription_status',
                                operator: '<>',
                                unit: 'user',
                                value: 'ACTIVE',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });

    test('should return false for = when user property is null', () => {
        UserStateManager.userData = {
            user_properties: {},
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-null-eq',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'subscription_status',
                                operator: '=',
                                unit: 'user',
                                value: 'ACTIVE',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(false);
    });

    test('should return false for > when user property is null', () => {
        UserStateManager.userData = {
            user_properties: {},
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-null-gt',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'age',
                                operator: '>',
                                unit: 'user',
                                value: 0,
                                valueType: 'INT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(false);
    });

    test('should return true for <> boolean when user property is null', () => {
        UserStateManager.userData = {
            user_properties: {},
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-null-bool-neq',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'isCompany',
                                operator: '<>',
                                unit: 'user',
                                value: true,
                                valueType: 'BOOL',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });
});

describe('array does not contain (NOT_INCLUDE) operator', () => {
    test('should return true when array does not contain the element', () => {
        UserStateManager.userData = {
            user_properties: {
                roles: ['student', 'viewer'],
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-not-has-element',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'roles',
                                operator: 'NOT_INCLUDE',
                                unit: 'user',
                                value: 'creator',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });

    test('should return false when array contains the element', () => {
        UserStateManager.userData = {
            user_properties: {
                roles: ['student', 'creator'],
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-not-has-element-false',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'roles',
                                operator: 'NOT_INCLUDE',
                                unit: 'user',
                                value: 'creator',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(false);
    });

    test('matches NOT_INCLUDE when the user property is missing', () => {
        UserStateManager.userData = {
            user_properties: {},
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-not-has-element-null',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'roles',
                                operator: 'NOT_INCLUDE',
                                unit: 'user',
                                value: 'creator',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });

    test('should return true for NOT_INCLUDE with empty array', () => {
        UserStateManager.userData = {
            user_properties: {
                roles: [],
            },
            sdk_type: 'js',
            sdk_version: '2.17.6',
            platform: 'web',
        };

        const campaign: Campaign = {
            id: 'test-not-has-element-empty',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            segment_type: 'condition',
            segment_info: {
                groups: [
                    {
                        conditions: [
                            {
                                attribute: 'roles',
                                operator: 'NOT_INCLUDE',
                                unit: 'user',
                                value: 'creator',
                                valueType: 'TEXT',
                            },
                        ],
                        condition_operator: null,
                    },
                ],
                group_operator: null,
            },
        };

        expect(WebMessageManager.isEntityOfSegment(campaign, {}, null)).toBe(true);
    });
});

describe('triggering event filter with NOT_INCLUDE and null handling', () => {
    test('should correctly filter event params with NOT_INCLUDE operator', () => {
        const campaign: Campaign = {
            id: 'test-event-filter-not-has',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            triggering_event_filters: [
                [
                    {
                        key: 'tags',
                        operator: 'NOT_INCLUDE',
                        value: 'premium',
                        value_type: 'TEXT',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
            delay: 0,
        };

        const result1 = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            tags: ['basic', 'free'],
        });
        const result2 = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {
            tags: ['premium', 'paid'],
        });

        expect(result1).toBe(true);
        expect(result2).toBe(false);
    });

    test('should return true for <> event filter when param is not present', () => {
        const campaign: Campaign = {
            id: 'test-event-filter-null-neq',
            status: 1,
            channel: 'in-web-message',
            updated_at: '2023-04-30T00:00:00.000Z',
            message: {
                html_url: '',
                modal_properties: { template_name: 'test-template' } as InWebMessageTemplateProps,
            },
            triggering_conditions: [[{ type: 'event_name', operator: '=', operand: 'test-event' }]],
            triggering_event_filters: [
                [
                    {
                        key: 'category',
                        operator: '<>',
                        value: 'vip',
                        value_type: 'TEXT',
                    },
                ],
            ],
            segment_type: 'condition',
            segment_info: { groups: [], group_operator: null },
            delay: 0,
        };

        const result = WebMessageManager.isEventApplicableForCampaign(campaign, 'test-event', {});
        expect(result).toBe(true);
    });
});
