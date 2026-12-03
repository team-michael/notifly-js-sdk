/* eslint-disable @typescript-eslint/no-explicit-any */
import { NotiflyInternalEvent } from '../Event';
import { CampaignStatus, type Campaign } from '../Interfaces/Campaign';
import { KmpSegmentEvaluator } from '../KmpCore';
import { UserStateManager } from '../User/State';
import { WebMessageScheduler } from './Scheduler';

type PopupEvent = { name: string; parameters: Record<string, any> };
type PreparedEventPredicates = ReturnType<typeof KmpSegmentEvaluator.compileEventPredicates>;
type PreparedPopupSegment = {
    segment: ReturnType<typeof KmpSegmentEvaluator.compilePopupSegment>;
    countEventNames: Set<string>;
};
type EventHistory = { rows: { kstDate: string; count: number }[]; allTime: boolean };

export class WebMessageManager {
    private static readonly _preparedSegments = new WeakMap<Campaign, PreparedPopupSegment>();
    private static readonly _preparedEventPredicates = new WeakMap<
        Campaign,
        { trigger: PreparedEventPredicates; cancellation: PreparedEventPredicates }
    >();

    static async initialize() {
        await UserStateManager.sync({
            handleExternalUserIdMismatch: true,
        });
        WebMessageScheduler.initialize();
    }

    static updateEventCountsAndMaybeTriggerWebMessages(
        eventName: string,
        eventParams: Record<string, any>,
        externalUserID: string | null,
        segmentationEventParamKeys?: string[] | null
    ) {
        const evaluationAt = Date.now();
        UserStateManager.updateEventCounts(eventName, eventParams, segmentationEventParamKeys, evaluationAt);
        const event = this._createPopupEvent(eventName, eventParams);
        this._checkCancellationConditions(event);
        const campaigns = this._getMatchingCampaigns(
            UserStateManager.inWebMessageCampaigns,
            event,
            externalUserID,
            evaluationAt
        );
        this._triggerWebMessages(campaigns, eventName, eventParams, externalUserID);
    }

    // Server events use the same event-count snapshot as locally logged events.
    static maybeTriggerWebMessagesAndUpdateEventCounts = this.updateEventCountsAndMaybeTriggerWebMessages;

    private static _createPopupEvent(name: string, parameters: Record<string, any>): PopupEvent {
        const prototype = parameters && typeof parameters === 'object' ? Object.getPrototypeOf(parameters) : null;
        if (
            prototype === null ||
            prototype === Object.prototype ||
            Object.prototype.toString.call(parameters) !== '[object Object]'
        ) {
            return { name, parameters };
        }

        // Copy own properties without invoking accessors. KMP handles unreadable values when evaluating conditions.
        return { name, parameters: Object.create(null, Object.getOwnPropertyDescriptors(parameters)) };
    }

    private static _triggerWebMessages(
        campaigns: Campaign[],
        eventName: string,
        eventParams: Record<string, any>,
        externalUserID: string | null
    ) {
        if (campaigns.length === 0) {
            return;
        }

        const schedule = (eligibleCampaigns: Campaign[]) =>
            this._compactCampaigns(eligibleCampaigns).forEach((campaign) =>
                WebMessageScheduler.scheduleInWebMessage(campaign, eventName, eventParams, externalUserID)
            );

        if (document.readyState === 'loading') {
            const matchedRevisions = new Map(campaigns.map((campaign) => [campaign.id, campaign.updated_at]));
            const task = () => {
                window.removeEventListener('DOMContentLoaded', task);
                const now = Date.now();
                // Reuse the event-time segment result only for the campaign revision that matched it.
                const eligibleCampaigns = UserStateManager.inWebMessageCampaigns.filter(
                    (campaign) =>
                        matchedRevisions.has(campaign.id) &&
                        matchedRevisions.get(campaign.id) === campaign.updated_at &&
                        this._isCampaignActive(campaign, now) &&
                        this._passesSegmentGates(campaign, externalUserID, now)
                );
                schedule(eligibleCampaigns);
            };
            window.addEventListener('DOMContentLoaded', task);
        } else {
            schedule(campaigns);
        }
    }

    private static _getMatchingCampaigns(
        campaigns: Campaign[],
        event: PopupEvent,
        externalUserID: string | null,
        evaluationAt: number
    ) {
        const candidates = campaigns.filter(
            (campaign) =>
                this._isCampaignActive(campaign, evaluationAt) &&
                this._isEventApplicableForCampaign(campaign, event) &&
                this._passesSegmentGates(campaign, externalUserID, evaluationAt)
        );
        return this._evaluateSegments(candidates, event, evaluationAt);
    }

    /**
     * Compare function for sorting campaigns by delay in ascending order.
     * If those are equal, sort by updated_at in descending order.
     */
    private static _compareCampaigns(a: Campaign, b: Campaign) {
        const delayA = a.delay || 0;
        const delayB = b.delay || 0;

        if (delayA < delayB) {
            return -1;
        } else if (delayA > delayB) {
            return 1;
        } else {
            return a.updated_at > b.updated_at ? -1 : 1;
        }
    }

    /**
     * This function assumes that all campaigns should be scheduled and sorted with _compareCampaigns function.
     * This function removes campaigns that are scheduled to be shown at the same time.
     * When there are multiple campaigns scheduled to be shown at the same time, the one with the latest updated_at will be chosen.
     */
    private static _compactCampaigns(campaigns: Campaign[]) {
        if (campaigns.length <= 1) {
            return campaigns;
        }

        const sortedCampaigns = campaigns.sort(this._compareCampaigns);
        const result: Campaign[] = [sortedCampaigns[0]];

        let seenDelay = sortedCampaigns[0].delay || 0;
        for (let idx = 1; idx < sortedCampaigns.length; idx++) {
            const campaign = sortedCampaigns[idx];
            const delay = campaign.delay || 0;

            if (delay !== seenDelay) {
                result.push(campaign);
                seenDelay = delay;
            }
        }

        return result;
    }

    /**
     * Check if any scheduled campaigns should be cancelled based on the incoming event.
     */
    private static _checkCancellationConditions(event: PopupEvent) {
        const scheduledCampaignIds = WebMessageScheduler.getScheduledCampaignIds();
        if (scheduledCampaignIds.length === 0) {
            return;
        }

        const campaigns = UserStateManager.inWebMessageCampaigns;
        for (const campaignId of scheduledCampaignIds) {
            const campaign = campaigns.find((candidate) => candidate.id === campaignId);
            if (campaign && KmpSegmentEvaluator.matchesEvent(this._getEventPredicates(campaign).cancellation, event)) {
                WebMessageScheduler.descheduleInWebMessage(campaignId);
            }
        }
    }

    private static _isCampaignActive(campaign: Campaign, evaluationAt: number) {
        if (!campaign.starts?.[0]) {
            return false;
        }

        const currentTimestamp = Math.floor(evaluationAt / 1000);
        return (
            campaign.status === CampaignStatus.ACTIVE &&
            campaign.starts[0] <= currentTimestamp &&
            (!campaign.end || campaign.end > currentTimestamp)
        );
    }

    private static _getEventPredicates(campaign: Campaign) {
        let prepared = this._preparedEventPredicates.get(campaign);
        if (!prepared) {
            prepared = {
                trigger: KmpSegmentEvaluator.compileEventPredicates({
                    nameConditions: campaign.triggering_conditions,
                    parameterFilters: campaign.triggering_event_filters,
                }),
                cancellation: KmpSegmentEvaluator.compileEventPredicates({
                    nameConditions: campaign.cancellation_conditions,
                    parameterFilters: campaign.cancellation_event_filters,
                }),
            };
            this._preparedEventPredicates.set(campaign, prepared);
        }
        return prepared;
    }

    private static _isEventApplicableForCampaign(campaign: Campaign, event: PopupEvent) {
        return KmpSegmentEvaluator.matchesEvent(this._getEventPredicates(campaign).trigger, event);
    }

    private static _passesSegmentGates(campaign: Campaign, externalUserID: string | null, evaluationAt: number) {
        if (campaign.segment_type !== 'condition') {
            // This function should be called for condition-based user segmentation only
            return false;
        }

        if (
            campaign.testing &&
            (!externalUserID || !campaign.whitelist || !campaign.whitelist.includes(externalUserID))
        ) {
            // This campaign is a testing campaign, but the user is not whitelisted
            return false;
        }

        const currentTimestamp = Math.floor(evaluationAt / 1000);
        if (campaign.re_eligible_condition) {
            const hideUntil = UserStateManager.userData.campaign_hidden_until?.[`${campaign.id}`];
            if (hideUntil && currentTimestamp <= hideUntil) {
                // Hidden
                return false;
            }
        }

        const message = campaign.message;
        const modalProperties = message.modal_properties;
        const templateName = modalProperties.template_name;
        if (UserStateManager.userData && UserStateManager.userData.user_properties) {
            const hideUntilTimestamp =
                UserStateManager.userData.user_properties[
                    `${NotiflyInternalEvent.HIDE_IN_WEB_MESSAGE}_${templateName}`
                ];
            if (currentTimestamp <= hideUntilTimestamp) {
                // Hidden
                return false;
            }
        }

        return true;
    }

    private static _preparePopupSegment(campaign: Campaign): PreparedPopupSegment {
        const cached = this._preparedSegments.get(campaign);
        if (cached) {
            return cached;
        }

        const countEventNames = new Set<string>();
        const groups = campaign.segment_info?.groups;
        if (Array.isArray(groups)) {
            for (const group of groups) {
                if (!Array.isArray(group?.conditions)) {
                    continue;
                }
                for (const condition of group.conditions) {
                    if (condition?.unit === 'event' && typeof condition.event === 'string') {
                        countEventNames.add(condition.event);
                    }
                }
            }
        }

        const prepared = { segment: KmpSegmentEvaluator.compilePopupSegment(campaign.segment_info), countEventNames };
        this._preparedSegments.set(campaign, prepared);
        return prepared;
    }

    private static _evaluateSegments(campaigns: Campaign[], event: PopupEvent | undefined, evaluationAt: number) {
        if (campaigns.length === 0) {
            return [];
        }

        const prepared = campaigns.map((campaign) => this._preparePopupSegment(campaign));
        const eventHistory: Record<string, EventHistory> = Object.create(null);
        // User state has no coverage metadata. Treat the available rows as the history for each configured event.
        for (const { countEventNames } of prepared) {
            for (const name of countEventNames) {
                eventHistory[name] ??= { rows: [], allTime: true };
            }
        }

        if (Object.keys(eventHistory).length > 0) {
            for (const row of UserStateManager.eventIntermediateCounts) {
                eventHistory[row.name]?.rows.push({ kstDate: row.dt, count: row.count });
            }
        }

        const {
            user_properties,
            external_user_id,
            random_bucket_number,
            platform,
            os_version,
            app_version,
            sdk_version,
            sdk_type,
        } = UserStateManager.userData;
        const context = KmpSegmentEvaluator.createEvaluationContext({
            evaluationAt,
            user: { values: user_properties ?? {} },
            userMetadata: { values: { external_user_id, random_bucket_number } },
            device: { values: { platform, os_version, app_version, sdk_version, sdk_type } },
            event,
            eventHistory,
        });
        return campaigns.filter((_, index) => KmpSegmentEvaluator.evaluateSegment(prepared[index].segment, context));
    }

    public static isEntityOfSegment(
        campaign: Campaign,
        eventParams: Record<string, any>,
        externalUserID: string | null,
        eventName?: string
    ): boolean {
        const evaluationAt = Date.now();
        if (!this._passesSegmentGates(campaign, externalUserID, evaluationAt)) {
            return false;
        }

        const event = eventName ? this._createPopupEvent(eventName, eventParams) : undefined;
        return this._evaluateSegments([campaign], event, evaluationAt).length > 0;
    }

    public static isEventApplicableForCampaign(
        campaign: Campaign,
        eventName: string,
        eventParams: Record<string, any>
    ) {
        return this._isEventApplicableForCampaign(campaign, this._createPopupEvent(eventName, eventParams));
    }

    public static getCampaignsToSchedule(
        campaigns: Campaign[],
        eventName: string,
        eventParams: Record<string, any>,
        externalUserID: string | null,
        evaluationAt = Date.now()
    ) {
        const event = this._createPopupEvent(eventName, eventParams);
        return this._compactCampaigns(this._getMatchingCampaigns(campaigns, event, externalUserID, evaluationAt));
    }
}
