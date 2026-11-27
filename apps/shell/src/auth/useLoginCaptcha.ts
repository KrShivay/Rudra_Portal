import { useCallback, useEffect } from "react";
import { useIssueCaptchaQuery } from "@rd/api-client";

export function useLoginCaptcha(clearAnswer: () => void, enabled: boolean, busy: boolean) {
  const captcha = useIssueCaptchaQuery(undefined, {
    skip: !enabled,
    refetchOnMountOrArgChange: true,
  });
  const { data, fulfilledTimeStamp, isError, isFetching, refetch } = captcha;
  const refresh = useCallback(() => {
    clearAnswer();
    void refetch();
  }, [clearAnswer, refetch]);
  const refreshAt =
    data && fulfilledTimeStamp !== undefined
      ? fulfilledTimeStamp + Math.max(0, data.expiresIn * 1000 - 5000)
      : 0;

  useEffect(() => {
    if (!enabled || busy || isError || isFetching || !refreshAt) return;
    const timer = setTimeout(refresh, Math.max(0, refreshAt - Date.now()));
    return () => clearTimeout(timer);
  }, [enabled, busy, isError, isFetching, refreshAt, refresh]);

  return { data, isError, isFetching, refresh, refreshAt };
}
