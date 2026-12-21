/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import { baseApi } from './baseApi';
import { idOf, type SystemRecord } from '../../utils/recordKey';
import { serializeFilter, type FilterInput } from '../../utils/serializeFilter';
import axios, { type AxiosProgressEvent } from 'axios';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import type { RootState } from '../index';

// Storage tag constants
export const STORAGE_TAG = 'Storage' as const;

const STORAGE_TAGS = {
  LIST: { type: STORAGE_TAG, id: 'LIST' },
  BROWSE: { type: STORAGE_TAG, id: 'BROWSE' },
} as const;

const createStorageIdTags = (id: string) => [
  { type: STORAGE_TAG, id },
  STORAGE_TAGS.LIST,
  STORAGE_TAGS.BROWSE,
];

export interface Storage extends SystemRecord {
  name: string;
  url?: string;
  created_at?: string;
  updated_at?: string;
  content?: {
    type: string;
    size?: number;
  };
}

export interface StorageListResponse {
  data: Storage[];
  meta: {
    total: number;
  };
}

export interface StorageOptions {
  filter?: FilterInput;
  limit?: number;
  skip?: number;
  sort?: object;
  paginate?: boolean;
}

export interface UploadFilesRequest {
  files: FileList;
  prefix?: string;
  onProgress?: (progress: number) => void;
}

export interface UpdateStorageItemRequest {
  id: string;
  file: File;
}

export interface UpdateStorageNameRequest {
  id: string;
  name: string;
}

export const storageApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getStorageItems: builder.query<StorageListResponse, StorageOptions | void>({
      query: (options: StorageOptions = {}) => {
        const params = new URLSearchParams();
        const { limit, skip, sort, filter, paginate } = options;

        if (limit != null) params.append('limit', String(limit));
        if (skip != null) params.append('skip', String(skip));
        if (sort) params.append('sort', JSON.stringify(sort));
        if (filter) params.append('filter', serializeFilter(filter));
        params.append('paginate', JSON.stringify(paginate ?? false));

        const qs = params.toString();
        return qs ? `/storage?${qs}` : `/storage`;
      },
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map((item) => ({ type: STORAGE_TAG, id: idOf(item) })),
              STORAGE_TAGS.LIST,
            ]
          : [STORAGE_TAGS.LIST],
    }),

    getStorageItem: builder.query<Storage, string>({
      query: (id) => `/storage/${id}`,
      providesTags: (result, error, id) => [{ type: STORAGE_TAG, id }],
    }),

    uploadFiles: builder.mutation<Storage[], UploadFilesRequest>({
      queryFn: async ({ files, prefix, onProgress }, api) => {
        try {
          const state = api.getState() as RootState;
          const token = state.auth?.token;

          const formData = new FormData();
          for (const file of Array.from(files)) {
            formData.append('files', file);
          }
          if (prefix) formData.append('prefix', prefix);

          const headers: Record<string, string> = {};
          if (token) {
            headers.Authorization = `IDENTITY ${token}`;
          }

          const baseUrl = import.meta.env.VITE_BASE_URL || "/api";
          const url = baseUrl.endsWith('/') ? `${baseUrl}storage` : `${baseUrl}/storage`;

          const result = await axios({
            url,
            method: 'POST',
            data: formData,
            headers,
            onUploadProgress: onProgress
              ? (progressEvent: AxiosProgressEvent) => {
                  const progress = Math.round(
                    (progressEvent.loaded * 100) / (progressEvent.total ?? 1)
                  );
                  onProgress(progress);
                }
              : undefined,
          });

          return { data: result.data as Storage[] };
        } catch (axiosError: any) {
          const err = axiosError;
          return {
            error: {
              status: err.response?.status,
              data: err.response?.data || err.message,
            } as FetchBaseQueryError,
          };
        }
      },
      invalidatesTags: [STORAGE_TAGS.LIST, STORAGE_TAGS.BROWSE, 'Stats'],
    }),

    updateStorageItem: builder.mutation<Storage, UpdateStorageItemRequest>({
      query: ({ id, file }) => {
        const formData = new FormData();
        formData.append('file', file);

        return {
          url: `/storage/${id}`,
          method: 'PUT',
          body: formData,
        };
      },
      invalidatesTags: (result, error, { id }) => createStorageIdTags(id),
    }),

    deleteStorageItem: builder.mutation<void, string>({
      query: (id) => ({
        url: `/storage/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [...createStorageIdTags(id), 'Stats'],
    }),

    updateStorageName: builder.mutation<Storage, UpdateStorageNameRequest>({
      query: ({ id, name }) => ({
        url: `/storage/${id}`,
        method: 'PATCH',
        body: { name },
      }),
      invalidatesTags: (result, error, { id }) => createStorageIdTags(id),
    }),

    deleteManyStorageItems: builder.mutation<void, (string | {id: string})[]>({
      query: (items) => ({
        url: `/storage`,
        method: 'DELETE',
        body: items.map(item => (typeof item === 'string' ? item : item.id)),
      }),
      invalidatesTags: [STORAGE_TAGS.LIST, STORAGE_TAGS.BROWSE, 'Stats'],
    }),

    browseStorage: builder.query<Storage[], StorageOptions & { path?: string }>({
      query: (options: StorageOptions & { path?: string } = {}) => {
        const params = new URLSearchParams();
        const { path, limit, skip, sort, filter, paginate } = options;

        if (path) params.append('path', path);
        if (limit != null) params.append('limit', String(limit));
        if (skip != null) params.append('skip', String(skip));
        if (sort) params.append('sort', JSON.stringify(sort));
        if (filter) params.append('filter', serializeFilter(filter));
        params.append('paginate', JSON.stringify(paginate ?? false));

        const qs = params.toString();
        return qs ? `/storage/browse?${qs}` : `/storage/browse`;
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((item) => ({ type: STORAGE_TAG, id: idOf(item) })),
              STORAGE_TAGS.BROWSE,
            ]
          : [STORAGE_TAGS.BROWSE],
    })
  }),
});

export const {
  useGetStorageItemsQuery,
  useLazyGetStorageItemsQuery,
  useGetStorageItemQuery,
  useUploadFilesMutation,
  useUpdateStorageItemMutation,
  useDeleteStorageItemMutation,
  useUpdateStorageNameMutation,
  useDeleteManyStorageItemsMutation,
  useBrowseStorageQuery,
  useLazyBrowseStorageQuery,
} = storageApi;
