import {useCallback, useMemo} from "react";
import {useDispatch, useSelector} from "react-redux";
import {clearToken, selectIsAuthenticated, selectToken} from "../store/slices/authSlice";
import {baseApi} from "../store/api/baseApi";
import {decodeToken} from "../utils/authToken";
import type {AuthTokenJWTPayload} from "../types/auth";

export type AuthState = {
  token: string | null;
  user: AuthTokenJWTPayload | null;
  isAuthenticated: boolean;
  logout: () => void;
};

export function useAuth(): AuthState {
  const dispatch = useDispatch();
  const token = useSelector(selectToken);
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const user = useMemo(() => decodeToken(token), [token]);

  const logout = useCallback(() => {
    dispatch(clearToken());
    dispatch(baseApi.util.resetApiState());
  }, [dispatch]);

  return useMemo(
    () => ({token, user, isAuthenticated, logout}),
    [token, user, isAuthenticated, logout]
  );
}
