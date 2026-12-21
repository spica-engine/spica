import {createSlice, type PayloadAction} from "@reduxjs/toolkit";
import type {RootState} from "../index";
import {getStoredToken, removeStoredToken, storeToken} from "../../utils/authToken";

interface AuthState {
  token: string | null;
  isAuthenticated: boolean;
}

const storedToken = getStoredToken();

const initialState: AuthState = {
  token: storedToken,
  isAuthenticated: !!storedToken
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setToken: (state, action: PayloadAction<string>) => {
      state.token = action.payload;
      state.isAuthenticated = true;
      storeToken(action.payload);
    },
    clearToken: state => {
      state.token = null;
      state.isAuthenticated = false;
      removeStoredToken();
    },
    syncToken: (state, action: PayloadAction<string | null>) => {
      state.token = action.payload;
      state.isAuthenticated = !!action.payload;
    }
  }
});

export const {setToken, clearToken, syncToken} = authSlice.actions;

export const selectToken = (state: RootState): string | null => state.auth.token;
export const selectIsAuthenticated = (state: RootState): boolean => state.auth.isAuthenticated;
export const selectParsedToken = (state: RootState): string | null => state.auth.token;

export default authSlice.reducer;
