import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { baseApi } from './api/baseApi';
import authReducer from './slices/authSlice';
import storageReducer from './slices/storageSlice';
import entrySelectionReducer from './slices/entrySelectionSlice';
import { syncToken } from './slices/authSlice';
import { errorToastMiddleware } from './errorToast';
import { getStoredToken, TOKEN_STORAGE_KEY } from '../utils/authToken';

export const store = configureStore({
  reducer: {
    [baseApi.reducerPath]: baseApi.reducer,
    auth: authReducer,
    storage: storageReducer,
    entrySelection: entrySelectionReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [baseApi.util.resetApiState.type],
      },
    }).concat(baseApi.middleware, errorToastMiddleware),
});

setupListeners(store.dispatch);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === null || event.key === TOKEN_STORAGE_KEY) {
      store.dispatch(syncToken(getStoredToken()));
    }
  });
}

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export {
  setToken,
  clearToken,
  selectToken,
  selectIsAuthenticated,
  selectParsedToken,
} from './slices/authSlice';

export {
  setDirectory,
  setCurrentDirectory,
  setSearchQuery,
  setSearchResults,
  setFilterQuery,
  handleFolderClick,
  resetStorage,
  selectDirectory,
  selectCurrentDirectory,
  selectSearchQuery,
  selectSearchResults,
  selectStorageFilterQuery,
} from './slices/storageSlice';


export {
  selectEntry,
  selectEntries,
  deselectEntry,
  deselectEntries,
  resetBucketSelection,
  resetAllSelections,
  selectSelectedEntryIds,
} from './slices/entrySelectionSlice';
