import React, {useCallback} from "react";
import {Link} from "react-router-dom";
import type {Activity} from "../../store/api";
import {useGetIdentityQuery} from "../../store/api/identityApi";
import {useGetUserQuery} from "../../store/api/userApi";
import {useGetPolicyQuery} from "../../store/api/policyApi";
import {useGetApiKeyQuery} from "../../store/api/apiKeyApi";
import {useGetStorageItemQuery} from "../../store/api/storageApi";
import {useGetDashboardQuery} from "../../store/api/dashboardApi";
import {useGetWebhookQuery} from "../../store/api/webhookApi";
import {useGetBucketEntryQuery, type BucketType} from "../../store/api/bucketApi";
import {useEngine} from "../../hooks/useEngine";
import {relationLabelField} from "../../domain/relationTarget";
import {idOf} from "../../utils/recordKey";
import {
  activityNameTarget,
  buildActivityLink,
  formatActivityResource,
  type ResourceKind,
  type ResourceNameLookup
} from "./activityUtils";

type ActivityResourceProps = {
  activity: Activity;
  buckets?: BucketType[];
  /** Bucket and function names, which are loaded once for the whole page. */
  lookupName: ResourceNameLookup;
  className?: string;
  linkClassName?: string;
};

const DELETE_ACTION = 3;

/**
 * The Resource cell of the activity table. It looks up the name of the one record the
 * activity points at (an entry's primary field, an identity, a file...). RTK Query caches
 * and de-duplicates the requests, so rows about the same record share one. Deleted
 * records are not fetched; they keep their short id.
 */
const ActivityResource: React.FC<ActivityResourceProps> = ({
  activity,
  buckets,
  lookupName,
  className,
  linkClassName
}) => {
  const engine = useEngine();
  const target = Number(activity.action) === DELETE_ACTION ? undefined : activityNameTarget(activity.resource);
  const skipUnless = (kind: ResourceKind) => target?.kind !== kind;
  const id = target?.id ?? "";

  const entry = useGetBucketEntryQuery(
    {bucketId: target?.bucketId ?? "", entryId: id},
    {skip: skipUnless("entry") || !target?.bucketId}
  );
  const identity = useGetIdentityQuery(id, {skip: skipUnless("identity")});
  const user = useGetUserQuery(id, {skip: skipUnless("user")});
  const policy = useGetPolicyQuery(id, {skip: skipUnless("policy")});
  const apiKey = useGetApiKeyQuery(id, {skip: skipUnless("apikey")});
  const file = useGetStorageItemQuery(id, {skip: skipUnless("file")});
  const dashboard = useGetDashboardQuery(id, {skip: skipUnless("dashboard")});
  const webhook = useGetWebhookQuery(id, {skip: skipUnless("webhook")});

  const resolvedName = (() => {
    switch (target?.kind) {
      case "entry": {
        const bucket = buckets?.find(b => idOf(b) === target.bucketId);
        const field = relationLabelField(engine, bucket);
        const value = field ? (entry.data as Record<string, unknown> | undefined)?.[field] : undefined;
        return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
      }
      case "identity":
        return identity.data?.identifier;
      case "user":
        return (user.data as {username?: string} | undefined)?.username;
      case "policy":
        return (policy.data as {name?: string} | undefined)?.name;
      case "apikey":
        return (apiKey.data as {name?: string} | undefined)?.name;
      case "file":
        return file.data?.name;
      case "dashboard":
        return (dashboard.data as {name?: string} | undefined)?.name;
      case "webhook":
        return (webhook.data as {title?: string} | undefined)?.title;
      default:
        return undefined;
    }
  })();

  const lookup = useCallback<ResourceNameLookup>(
    (kind, lookupId) =>
      target && kind === target.kind && lookupId === target.id ? resolvedName : lookupName(kind, lookupId),
    [target?.kind, target?.id, resolvedName, lookupName]
  );

  const text = formatActivityResource(activity.resource, lookup);
  const raw = Array.isArray(activity.resource) ? activity.resource.join("/") : undefined;
  const link = buildActivityLink(activity);

  return link ? (
    <Link to={`/${link}`} className={`${linkClassName ?? ""} ${className ?? ""}`} title={raw}>
      {text}
    </Link>
  ) : (
    <span className={className} title={raw}>
      {text}
    </span>
  );
};

export default ActivityResource;
