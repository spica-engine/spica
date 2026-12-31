import { useCallback, useState } from "react";
import { useHref, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import {
  useGetStrategiesQuery,
  useGetStrategyLoginUrlMutation,
  useLoginMutation,
  useVerifyAuthFactorMutation,
  useLogoutMutation,
  isAuthFactorChallenge,
} from "../store/api";
import type { AuthFactorChallengeResponse } from "../store/api";
import { clearToken } from "../store";
import { LOGIN_PATH, resolveReturnTo } from "../utils/returnTo";
import { STRATEGY_CALLBACK_PATH, waitForStrategyCode } from "../utils/strategyLogin";

function useAuthService() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const returnTo = resolveReturnTo(location.state);
  const callbackHref = useHref(STRATEGY_CALLBACK_PATH);
  const [strategyPending, setStrategyPending] = useState(false);

  // RTK Query hooks
  const strategiesQuery = useGetStrategiesQuery();
  const [loginMutation, loginResult] = useLoginMutation();
  const [getStrategyLoginUrlMutation] = useGetStrategyLoginUrlMutation();
  const [verifyFactorMutation, verifyFactorResult] = useVerifyAuthFactorMutation();
  const [logoutMutation] = useLogoutMutation();

  // Maintain the same interface as your current authService
  const fetchStrategies = useCallback(() => {
    // RTK Query automatically fetches, but we can trigger refetch if needed
    return strategiesQuery.refetch();
  }, [strategiesQuery.refetch]);

  const login = useCallback(
    async (
      identifier: string,
      password: string
    ): Promise<AuthFactorChallengeResponse | null> => {
      const loginData = await loginMutation({ identifier, password }).unwrap();
      // MFA-enabled identity: credentials were accepted but a factor challenge
      // must be answered before a token is issued. Hand the challenge back to
      // the caller so it can render the second step instead of navigating.
      if (isAuthFactorChallenge(loginData)) {
        return loginData;
      }
      navigate(returnTo, { replace: true });
      return null;
    },
    [loginMutation, navigate, returnTo]
  );

  const loginWithStrategy = useCallback(
    async (strategyId: string): Promise<AuthFactorChallengeResponse | null> => {
      const popup = window.open("about:blank", "_blank", "width=500,height=700");
      if (!popup) {
        throw new Error("The login window was blocked. Allow pop-ups for this site and try again.");
      }

      setStrategyPending(true);
      try {
        const redirectUrl = new URL(callbackHref, window.location.origin).href;
        const { url, state, secret } = await getStrategyLoginUrlMutation({
          strategyId,
          redirectUrl,
        }).unwrap();
        const pendingCode = waitForStrategyCode(state);
        popup.location.href = url;
        const code = await pendingCode;
        const loginData = await loginMutation({ state, code, secret }).unwrap();
        if (isAuthFactorChallenge(loginData)) {
          return loginData;
        }
        navigate(returnTo, { replace: true });
        return null;
      } finally {
        popup.close();
        setStrategyPending(false);
      }
    },
    [callbackHref, getStrategyLoginUrlMutation, loginMutation, navigate, returnTo]
  );

  const verifyFactor = useCallback(
    async (answerUrl: string, answer: string) => {
      const data = await verifyFactorMutation({ answerUrl, answer }).unwrap();
      navigate(returnTo, { replace: true });
      return data;
    },
    [verifyFactorMutation, navigate, returnTo]
  );

  const logout = useCallback(async () => {
    try {
      await logoutMutation().unwrap();
      navigate(LOGIN_PATH);
    } catch (error) {
      // Even if logout fails on server, clear local state using Redux
      dispatch(clearToken());
      navigate(LOGIN_PATH);
    }
  }, [logoutMutation, navigate, dispatch]);

  return {
    // Data
    strategies: strategiesQuery.data || [],
    
    // Loading states
    strategiesLoading: strategiesQuery.isLoading,
    loginLoading: loginResult.isLoading,
    strategyPending,
    verifyFactorLoading: verifyFactorResult.isLoading,

    // Error states
    loginError: loginResult.error,
    verifyFactorError: verifyFactorResult.error,
    strategiesError: strategiesQuery.error,

    // Functions (maintaining same interface)
    fetchStrategies,
    login,
    loginWithStrategy,
    verifyFactor,
    logout,
    
    // Additional RTK Query benefits
    refetchStrategies: strategiesQuery.refetch,
  };
}

export default useAuthService;