import { baseApi } from './baseApi';
import { serializeFilter, type FilterInput } from '../../utils/serializeFilter';
import { bucketKeyField, idOf, keyOf, type SystemRecord } from "../../utils/recordKey";
import { statusApi } from "./statusApi";

// Types (migrated from bucketService.ts)
export type BucketDataType = {
  data: { [key: string]: any }[];
  meta: {
    total: number;
  };
};

export type BucketDataWithIdType = BucketDataType & { bucketId: string };

export type BucketCapabilities = {
  propertyTypes: string[];
};

export type BucketType = SystemRecord & {
  title: string;
  properties: Properties;
  required?: string[];
  description?: string;
  icon?: string;
  primary?: string;
  readOnly?: boolean;
  history?: boolean;
  order?: number;
  category?: string;
  acl?: {
    write: string;
    read: string;
  };
  documentSettings?: {
    countLimit: number;
    limitExceedBehaviour: "prevent" | "remove";
  };
  indexes?: {
    definition: Record<string, number | string>;
    options?: Record<string, any>;
  }[];
  [key: string]: any;
};

export type Properties = { [key: string]: Property };

export type Property =
  | BasicProperty
  | ArrayProperty
  | ObjectProperty
  | RelationProperty
  | LocationProperty;

interface IProperty {
  type: string;
  enum?: any[];
  // Field-level read ACL expression (references auth.* / document.*); when it
  // evaluates false the field is stripped from the response by the API.
  acl?: string;
  [key: string]: any;
}

interface BasicProperty extends IProperty {
  type: "string" | "textarea" | "color" | "richtext" | "storage" | "number" | "date" | "boolean" | "json" | "hash" | "encrypted";
  options: {
    translate?: boolean;
    history?: boolean;
    generated?: boolean;
  };
}

interface ArrayProperty extends IProperty {
  type: "array" | "multiselect";
  items: Property;
}

interface ObjectProperty extends IProperty {
  type: "object";
  properties: Properties;
  required?: string[];
}

interface RelationProperty extends IProperty {
  type: "relation";
  bucketId: string;
  relationType: "onetoone" | "onetomany";
  dependent?: boolean;
}

interface LocationProperty extends IProperty {
  type: "location";
  locationType?: "Point";
}

export type BucketDataQueryType = {
  paginate?: boolean;
  // `true` resolves every relation, a `string[]` resolves only the named relation
  // fields, `false`/omitted resolves none — matches the API's
  // OR(BooleanCheck, BOOLEAN, ARRAY(String)) pipe on `relation`.
  relation?: boolean | string[];
  limit?: number;
  sort?: Record<string, number>;
  skip?: number;
  filter?: FilterInput;
};

export type BucketDataQueryWithIdType = BucketDataQueryType & { bucketId: string };

export interface CreateBucketRequest {
  title: string;
  order: number;
  description?: string;
  icon?: string;
  primary?: string;
  readOnly?: boolean;
  history?: boolean;
  properties?: Properties;
  acl?: {
    write: string;
    read: string;
  };
  documentSettings?: {
    countLimit: number;
    limitExceedBehaviour: "prevent" | "remove";
  };
  indexes?: {
    definition: Record<string, number | string>;
    options?: Record<string, any>;
  }[];
}

export interface UpdateBucketRequest {
  title?: string;
  description?: string;
  icon?: string;
  primary?: string;
  readOnly?: boolean;
  history?: boolean;
  properties?: Properties;
  required?: string[];
  acl?: {
    write: string;
    read: string;
  };
  order?: number;
  category?: string;
  documentSettings?: {
    countLimit: number;
    limitExceedBehaviour: "prevent" | "remove";
  };
  indexes?: {
    definition: Record<string, number | string>;
    options?: Record<string, any>;
  }[];
}

export interface BucketListResponse {
  data: BucketType[];
  meta?: {
    total: number;
  };
}

export const bucketApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Get all buckets
    getBuckets: builder.query<BucketType[], {
      limit?: number;
      skip?: number;
      sort?: Record<string, 1 | -1>;
      filter?: Record<string, any>;
    } | void>({
      query: (params) => ({
        url: 'bucket',
        params: params ?? {},
      }),
      providesTags: ['Bucket'],
    }),

    getBucket: builder.query<BucketType, string>({
      query: (bucketId) => ({
        url: `bucket/${bucketId}`,
      }),
      providesTags: (result, error, bucketId) => [
        { type: 'Bucket', id: bucketId },
      ],
    }),

    getBucketData: builder.query<BucketDataType, {
      bucketId: string;
      paginate?: boolean;
      relation?: boolean | string[];
      limit?: number;
      sort?: Record<string, number>;
      skip?: number;
      filter?: FilterInput;
    }>({
      query: ({ bucketId, ...params }) => {
        const queryParams = new URLSearchParams();

        if (params.paginate != null) queryParams.append('paginate', String(params.paginate));
        // An array resolves only the named relation fields — each is sent as its
        // own repeated `relation=<field>` param to match ARRAY(String) on the API.
        // `false` is omitted entirely so no relation is resolved.
        if (Array.isArray(params.relation)) {
          params.relation.forEach(field => queryParams.append('relation', field));
        } else if (params.relation === true) {
          queryParams.append('relation', 'true');
        }
        if (params.limit != null) queryParams.append('limit', String(params.limit));
        if (params.skip != null) queryParams.append('skip', String(params.skip));
        if (params.sort) queryParams.append('sort', JSON.stringify(params.sort));
        if (params.filter) {
          queryParams.append('filter', serializeFilter(params.filter));
        }

        const qs = queryParams.toString();
        return qs ? `bucket/${bucketId}/data?${qs}` : `bucket/${bucketId}/data`;
      },
      providesTags: (result, error, { bucketId }) => [
        { type: 'BucketData', id: bucketId },
        'BucketData',
      ],
    }),

    getBucketEntry: builder.query<any, { bucketId: string; entryId: string }>({
      query: ({ bucketId, entryId }) => ({
        url: `bucket/${bucketId}/data/${entryId}`,
      }),
      providesTags: (result, error, { bucketId, entryId }) => [
        { type: 'BucketData', id: bucketId },
      ],
    }),

    getBucketCapabilities: builder.query<BucketCapabilities, void>({
      query: () => ({ url: 'bucket/capabilities' }),
    }),

    createBucket: builder.mutation<BucketType, CreateBucketRequest>({
      query: (body) => {
        const bucketData = {
          title: body.title,
          description: body.description || "Describe your new bucket",
          icon: body.icon || "view_stream",
          primary: body.primary || "title",
          readOnly: body.readOnly || false,
          history: body.history || false,
          properties: body.properties || {
            title: {
              type: "string",
              title: "title",
              description: "Title of the row",
              options: { translate: false }
            },
            description: {
              type: "textarea",
              title: "description",
              description: "Description of the row",
              options: { translate: false }
            }
          },
          acl: body.acl || {
            write: "true==true",
            read: "true==true"
          },
          order: body.order
        };

        return {
          url: 'bucket',
          method: 'POST',
          body: bucketData,
        };
      },
      invalidatesTags: ['Bucket', 'Stats'],
      // Optimistic update
      onQueryStarted: async (arg, { dispatch, queryFulfilled }) => {
        try {
          const { data: newBucket } = await queryFulfilled;
          // Update the buckets list cache
          dispatch(
            bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
              draft.push(newBucket);
            })
          );
        } catch {
          // If the mutation fails, the cache will be invalidated automatically
        }
      },
    }),

    // Update bucket
    updateBucket: builder.mutation<BucketType, { id: string; body: UpdateBucketRequest }>({
      query: ({ id, body }) => ({
        url: `bucket/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Bucket', id },
        { type: 'BucketData', id },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async ({ id, body }, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const bucket = draft.find((b) => idOf(b) === id);
            if (bucket) {
              Object.assign(bucket, body);
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Delete bucket
    deleteBucket: builder.mutation<{ message: string }, string>({
      query: (id) => ({
        url: `bucket/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Bucket', id },
        { type: 'BucketData', id },
        'Bucket',
        'Stats',
      ],
      // Optimistic update
      onQueryStarted: async (id, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            return draft.filter((bucket) => idOf(bucket) !== id);
          })
        );

        try { 
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Change bucket category
    changeBucketCategory: builder.mutation<BucketType, { bucketId: string; category: string }>({
      query: ({ bucketId, category }) => ({
        url: `bucket/${bucketId}`,
        method: 'PATCH',
        body: JSON.stringify({ category }),
        headers: {
          'Content-Type': 'application/merge-patch+json',
        },
      }),
      invalidatesTags: (result, error, { bucketId }) => [
        { type: 'Bucket', id: bucketId },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async ({ bucketId, category }, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const bucket = draft.find((b) => idOf(b) === bucketId);
            if (bucket) {
              bucket.category = category;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Update bucket order
    updateBucketOrder: builder.mutation<BucketType, { bucketId: string; order: number }>({
      query: ({ bucketId, order }) => ({
        url: `bucket/${bucketId}`,
        method: 'PATCH',
        body: JSON.stringify({ order }),
        headers: {
          'Content-Type': 'application/merge-patch+json',
        },
      }),
      invalidatesTags: (result, error, { bucketId }) => [
        { type: 'Bucket', id: bucketId },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async ({ bucketId, order }, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const bucket = draft.find((b) => idOf(b) === bucketId);
            if (bucket) {
              bucket.order = order;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Create bucket field (update bucket properties)
    createBucketField: builder.mutation<BucketType, BucketType>({
      query: (modifiedBucket) => ({
        url: `bucket/${idOf(modifiedBucket)!}`,
        method: 'PUT',
        body: modifiedBucket,
      }),
      invalidatesTags: (result, error, bucket) => [
        { type: 'BucketData', id: idOf(bucket)! },
      ],
      // Optimistic update for immediate UI response
      onQueryStarted: async (modifiedBucket, { dispatch, queryFulfilled }) => {
        // Optimistically update the cache
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const bucketIndex = draft.findIndex((b) => idOf(b) === idOf(modifiedBucket));
            if (bucketIndex !== -1) {
              draft[bucketIndex] = { ...draft[bucketIndex], ...modifiedBucket };
            }
          })
        );

        try {
          const { data: updatedBucket } = await queryFulfilled;
          // Replace optimistic update with server response
          dispatch(
            bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
              const bucketIndex = draft.findIndex((b) => idOf(b) === idOf(updatedBucket));
              if (bucketIndex !== -1) {
                draft[bucketIndex] = updatedBucket;
              }
            })
          );
        } catch {
          // Undo optimistic update on error
          patchResult.undo();
        }
      },
    }),

    // Update bucket rules (ACL)
    updateBucketRules: builder.mutation<BucketType, { 
      bucket: BucketType; 
      newRules: { write: string; read: string } 
    }>({
      query: ({ bucket, newRules }) => ({
        url: `bucket/${idOf(bucket)!}`,
        method: 'PUT',
        body: { ...bucket, acl: newRules },
      }),
      invalidatesTags: (result, error, { bucket }) => [
        { type: 'Bucket', id: idOf(bucket)! },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async ({ bucket, newRules }, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const foundBucket = draft.find((b) => idOf(b) === idOf(bucket));
            if (foundBucket) {
              foundBucket.acl = newRules;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Delete bucket history
    deleteBucketHistory: builder.mutation<{ message: string }, BucketType>({
      query: (bucket) => ({
        url: `bucket/${idOf(bucket)!}/history`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, bucket) => [
        { type: 'Bucket', id: idOf(bucket)! },
        { type: 'BucketData', id: idOf(bucket)! },
        'Bucket',
      ],
    }),

    // Update bucket history setting
    updateBucketHistory: builder.mutation<BucketType, BucketType>({
      query: (bucket) => ({
        url: `bucket/${idOf(bucket)!}`,
        method: 'PUT',
        body: {
          ...bucket,
          history: !bucket.history,
        },
      }),
      invalidatesTags: (result, error, bucket) => [
        { type: 'Bucket', id: idOf(bucket)! },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async (bucket, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const foundBucket = draft.find((b) => idOf(b) === idOf(bucket));
            if (foundBucket) {
              foundBucket.history = !foundBucket.history;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Update bucket readonly setting
    updateBucketReadonly: builder.mutation<BucketType, BucketType>({
      query: (bucket) => ({
        url: `bucket/${idOf(bucket)!}`,
        method: 'PUT',
        body: {
          ...bucket,
          readOnly: !bucket.readOnly,
        },
      }),
      invalidatesTags: (result, error, bucket) => [
        { type: 'Bucket', id: idOf(bucket)! },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async (bucket, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const foundBucket = draft.find((b) => idOf(b) === idOf(bucket));
            if (foundBucket) {
              foundBucket.readOnly = !foundBucket.readOnly;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Rename bucket
    renameBucket: builder.mutation<BucketType, { newTitle: string; bucket: BucketType }>({
      query: ({ newTitle, bucket }) => {
        const body = { ...bucket, title: newTitle };
        // Remove UI-specific properties
        delete (body as any).section;
        delete (body as any).index;
        
        return {
          url: `bucket/${idOf(bucket)!}`,
          method: 'PUT',
          body,
        };
      },
      invalidatesTags: (result, error, { bucket }) => [
        { type: 'Bucket', id: idOf(bucket)! },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async ({ newTitle, bucket }, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const foundBucket = draft.find((b) => idOf(b) === idOf(bucket));
            if (foundBucket) {
              foundBucket.title = newTitle;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),

    // Update bucket limitation
    updateBucketLimitation: builder.mutation<BucketType, { bucketId: string; body: BucketType }>({
      query: ({ bucketId, body }) => ({
        url: `bucket/${bucketId}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (result, error, { bucketId }) => [
        { type: 'Bucket', id: bucketId },
        'Bucket',
      ],
    }),

    // Update bucket limitation fields
    updateBucketLimitationFields: builder.mutation<BucketType, BucketType>({
      query: (bucket) => ({
        url: `bucket/${idOf(bucket)!}`,
        method: 'PUT',
        body: bucket,
      }),
      invalidatesTags: (result, error, bucket) => [
        { type: 'Bucket', id: idOf(bucket)! },
        'Bucket',
      ],
    }),

    // Create bucket entry
    createBucketEntry: builder.mutation<any, { bucketId: string; data: Record<string, any> }>({
      query: ({ bucketId, data }) => ({
        url: `bucket/${bucketId}/data`,
        method: 'POST',
        body: data,
      }),
      invalidatesTags: (result, error, { bucketId }) => [
        { type: 'BucketData', id: bucketId },
        'BucketData',
        'Stats',
      ],
      // Insert the created entry into every cached getBucketData variation for this
      // bucket (each keyed by its full query args) so it appears immediately instead
      // of only after the invalidation refetch. Patched after queryFulfilled because
      // the server assigns the key; the refetch reconciles ordering/filter edge cases.
      onQueryStarted: async ({ bucketId }, { dispatch, queryFulfilled, getState }) => {
        try {
          const { data: newEntry } = await queryFulfilled;
          const queries = (getState() as any)[bucketApi.reducerPath]?.queries ?? {};
          const keyField = keyFieldInState(getState(), bucketId);
          if (!keyField) return;

          for (const cacheKey in queries) {
            const cached = queries[cacheKey];
            if (cached?.endpointName !== 'getBucketData') continue;
            if ((cached.originalArgs as any)?.bucketId !== bucketId) continue;

            dispatch(
              bucketApi.util.updateQueryData('getBucketData', cached.originalArgs, (draft) => {
                if (draft.data.some((entry) => keyOf(entry, keyField) === keyOf(newEntry, keyField))) return;
                // Newest-first is the default sort, so prepend; only an explicit
                // ascending sort on the key appends. Any other sort the refetch corrects.
                const ascById = (cached.originalArgs as any)?.sort?.[keyField] === 1;
                if (ascById) draft.data.push(newEntry);
                else draft.data.unshift(newEntry);
                if (draft.meta && typeof draft.meta.total === 'number') {
                  draft.meta.total += 1;
                }
              })
            );
          }
        } catch {
          // On failure the cache is left untouched; the invalidation refetch keeps it correct.
        }
      },
    }),

    // Update bucket entry
    updateBucketEntry: builder.mutation<any, { bucketId: string; entryId: string; data: Record<string, any> }>({
      query: ({ bucketId, entryId, data }) => ({
        url: `bucket/${bucketId}/data/${entryId}`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: (result, error, { bucketId, entryId }) => [
        { type: 'BucketData', id: bucketId },
        'BucketData',
      ],
      // Optimistic update. getBucketData is cached per full query args
      // (paginate/relation/limit/sort/filter), so a single fixed-key patch keyed on
      // just { bucketId } never matches the live subscription and silently no-ops.
      // Patch every cached variation for this bucket instead, so an inline edit —
      // including a fully-controlled boolean toggle that would otherwise snap back to
      // its stale prop — reflects immediately rather than waiting on the refetch.
      onQueryStarted: async ({ bucketId, entryId, data }, { dispatch, queryFulfilled, getState }) => {
        const patchResults: { undo: () => void }[] = [];
        const queries = (getState() as any)[bucketApi.reducerPath]?.queries ?? {};
        const keyField = keyFieldInState(getState(), bucketId);

        for (const cacheKey in queries) {
          const cached = queries[cacheKey];
          if (cached?.endpointName !== 'getBucketData') continue;
          if ((cached.originalArgs as any)?.bucketId !== bucketId) continue;

          patchResults.push(
            dispatch(
              bucketApi.util.updateQueryData('getBucketData', cached.originalArgs, (draft) => {
                const entryIndex = draft.data.findIndex((entry) => keyOf(entry, keyField) === String(entryId));
                if (entryIndex !== -1) {
                  draft.data[entryIndex] = { ...draft.data[entryIndex], ...data };
                }
              })
            )
          );
        }

        try {
          await queryFulfilled;
        } catch {
          patchResults.forEach((patch) => patch.undo());
        }
      },
    }),

    // Delete bucket entry
    deleteBucketEntry: builder.mutation<{ message: string }, { entryId: string; bucketId: string }>({
      query: ({ entryId, bucketId }) => ({
        url: `bucket/${bucketId}/data/${entryId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, { bucketId }) => [
        { type: 'BucketData', id: bucketId },
        'BucketData',
        'Stats',
      ],
      // Optimistically remove the entry from every cached getBucketData variation for
      // this bucket (each keyed by its full query args) so the row disappears
      // immediately instead of lingering until the invalidation refetch. No rollback:
      // the delete flow always follows up with an explicit refresh (and invalidatesTags
      // refetches) as the source of truth, so a genuine failure — or a 500 the API can
      // return after the doc was already removed — reconciles without wrongly
      // resurrecting the row.
      onQueryStarted: async ({ entryId, bucketId }, { dispatch, getState }) => {
        const queries = (getState() as any)[bucketApi.reducerPath]?.queries ?? {};
        const keyField = keyFieldInState(getState(), bucketId);

        for (const cacheKey in queries) {
          const cached = queries[cacheKey];
          if (cached?.endpointName !== 'getBucketData') continue;
          if ((cached.originalArgs as any)?.bucketId !== bucketId) continue;

          dispatch(
            bucketApi.util.updateQueryData('getBucketData', cached.originalArgs, (draft) => {
              const entryIndex = draft.data.findIndex((entry) => keyOf(entry, keyField) === String(entryId));
              if (entryIndex !== -1) {
                draft.data.splice(entryIndex, 1);
                if (draft.meta && typeof draft.meta.total === 'number') {
                  draft.meta.total = Math.max(0, draft.meta.total - 1);
                }
              }
            })
          );
        }
      },
    }),

    // Get bucket data profiler entries
    getBucketDataProfile: builder.query<import('./userApi').ProfilerEntry[], {
      bucketId: string;
      filter?: Record<string, any>;
      limit?: number;
      skip?: number;
      sort?: Record<string, 1 | -1>;
    }>({
      query: ({ bucketId, filter, limit, skip, sort }) => {
        const queryParams: Record<string, string> = {};
        if (filter) queryParams['filter'] = JSON.stringify(filter);
        if (limit !== undefined) queryParams['limit'] = String(limit);
        if (skip !== undefined) queryParams['skip'] = String(skip);
        if (sort) queryParams['sort'] = JSON.stringify(sort);
        return { url: `bucket/${bucketId}/data/profile`, params: queryParams };
      },
    }),

    // Delete bucket field
    deleteBucketField: builder.mutation<BucketType, { bucketId: string; fieldKey: string; bucket: BucketType }>({
      query: ({ bucketId, fieldKey, bucket }) => {
        const { [fieldKey]: removed, ...updatedProperties } = bucket.properties;
        const updatedRequired = bucket.required?.filter(r => r !== fieldKey) ?? [];
        const updatedPrimary = bucket.primary === fieldKey ? 'title' : bucket.primary;

        const updatedBucket = {
          ...bucket,
          properties: updatedProperties,
          required: updatedRequired,
          primary: updatedPrimary,
        };


        return {
          url: `bucket/${bucketId}`,
          method: 'PUT',
          body: updatedBucket,
        };
      },
      invalidatesTags: (result, error, { bucketId }) => [
        { type: 'Bucket', id: bucketId },
        { type: 'BucketData', id: bucketId },
        'Bucket',
      ],
      // Optimistic update
      onQueryStarted: async ({ bucketId, fieldKey, bucket }, { dispatch, queryFulfilled }) => {
        const { [fieldKey]: removed, ...updatedProperties } = bucket.properties;
        const updatedRequired = bucket.required?.filter(r => r !== fieldKey) ?? [];
        const updatedPrimary = bucket.primary === fieldKey ? 'title' : bucket.primary;

        const patchResult = dispatch(
          bucketApi.util.updateQueryData('getBuckets', undefined, (draft) => {
            const foundBucket = draft.find((b) => idOf(b) === bucketId);
            if (foundBucket) {
              foundBucket.properties = updatedProperties;
              foundBucket.required = updatedRequired;
              foundBucket.primary = updatedPrimary;
            }
          })
        );

        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetBucketCapabilitiesQuery,
  useGetBucketsQuery,
  useGetBucketQuery,
  useGetBucketDataQuery,
  useGetBucketEntryQuery,
  useLazyGetBucketQuery,
  useLazyGetBucketDataQuery,
  useLazyGetBucketEntryQuery,
  useCreateBucketMutation,
  useUpdateBucketMutation,
  useDeleteBucketMutation,
  useChangeBucketCategoryMutation,
  useUpdateBucketOrderMutation,
  useCreateBucketFieldMutation,
  useUpdateBucketRulesMutation,
  useDeleteBucketHistoryMutation,
  useUpdateBucketHistoryMutation,
  useUpdateBucketReadonlyMutation,
  useRenameBucketMutation,
  useUpdateBucketLimitationMutation,
  useUpdateBucketLimitationFieldsMutation,
  useCreateBucketEntryMutation,
  useUpdateBucketEntryMutation,
  useDeleteBucketEntryMutation,
  useDeleteBucketFieldMutation,
  useGetBucketDataProfileQuery,
  useLazyGetBucketDataProfileQuery,
} = bucketApi;

function keyFieldInState(state: any, bucketId: string): string | undefined {
  const engine = statusApi.endpoints.getEngine.select()(state)?.data?.engine;
  const bucket = bucketApi.endpoints.getBucket.select(bucketId)(state)?.data;
  return bucketKeyField(engine, bucket);
}

export const bucketApiReducerPath = bucketApi.reducerPath;
export const bucketApiMiddleware = bucketApi.middleware;