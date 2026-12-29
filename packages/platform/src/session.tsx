import { usePlatformMessages } from "./i18n";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from "react";
import { Navigate } from "react-router";
import { useStore } from "react-redux";
import {
  api,
  ApiClientProvider,
  getGeoFix,
  subscribeGeoFix,
  type GetMeApiResponse,
} from "@rd/api-client";
import { useAppConfig } from "./index";

export type SecondFactor = "otp" | "pin";
export type SetupItem = GetMeApiResponse["required"][number];
export type SessionNotice = "expired" | "logged_out" | "otp_limit" | "pending_timeout";
export type Session =
  | { status: "loading" }
  | { status: "anonymous"; notice?: SessionNotice }
  | { status: "pending_2fa"; methods: SecondFactor[] }
  | {
      status: "active";
      epoch: number;
      agent: GetMeApiResponse;
      required: SetupItem[];
      moneyBlockedUntil: string | null;
    };
// `notice` is shown on the login screen when a refresh ends in anonymous.
type Actions = {
  refresh(notice?: SessionNotice, options?: { background?: boolean }): Promise<void>;
  logout(): Promise<void>;
};
const SessionContext = createContext<Session>({ status: "anonymous" });
const ActionsContext = createContext<Actions | null>(null);
const UnauthorizedContext = createContext<{ current: () => boolean } | null>(null);
const activeSessionKey = "rd:active-session";

function hadActiveSession() {
  try {
    return (
      typeof sessionStorage !== "undefined" && sessionStorage.getItem(activeSessionKey) === "1"
    );
  } catch {
    return false;
  }
}

function setActiveSessionFlag(active: boolean) {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (active) sessionStorage.setItem(activeSessionKey, "1");
    else sessionStorage.removeItem(activeSessionKey);
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
}

export function ApiStoreProvider({ children }: PropsWithChildren) {
  const { apiUrl } = useAppConfig();
  const listener = useRef<() => boolean>(() => true);
  const unauthorized = useCallback(() => listener.current(), []);
  return (
    <UnauthorizedContext.Provider value={listener}>
      <ApiClientProvider apiUrl={apiUrl} onUnauthorized={unauthorized}>
        {children}
      </ApiClientProvider>
    </UnauthorizedContext.Provider>
  );
}

const geoFixAt = () => getGeoFix()?.fixAt ?? null;

export function isLocationError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("status" in error) || error.status !== 428)
    return false;
  const data = "data" in error ? error.data : undefined;
  const code =
    data && typeof data === "object" && "code" in data ? (data as { code: unknown }).code : "";
  return typeof code === "string" && code.startsWith("LOCATION_");
}

// `waitForLocation`: hold the first session check until the location gate has accepted a fix,
// because the BFF answers 428 without one. A 428 never turns the session anonymous.
export function SessionProvider({
  children,
  waitForLocation = false,
}: PropsWithChildren<{ waitForLocation?: boolean }>) {
  const store = useStore() as ReturnType<typeof import("@rd/api-client").createApiStore>;
  const listener = useContext(UnauthorizedContext);
  if (!listener) throw new Error("SessionProvider requires ApiStoreProvider");
  const [session, setSession] = useState<Session>({ status: "loading" });
  const generation = useRef(0);
  const needsBootstrap = useRef(true);
  const fixAt = useSyncExternalStore(subscribeGeoFix, geoFixAt, geoFixAt);
  const epoch = useRef(0);
  const lastStatus = useRef<Exclude<Session["status"], "loading">>("anonymous");
  // A caller-chosen notice wins over the generic "expired" when the refresh itself hits a 401.
  const noticeRef = useRef<SessionNotice | undefined>(undefined);
  const update = useCallback((next: Session) => {
    if (next.status !== "loading") lastStatus.current = next.status;
    if (next.status === "active") setActiveSessionFlag(true);
    else if (next.status === "anonymous") setActiveSessionFlag(false);
    setSession(next);
  }, []);
  useEffect(() => {
    const requests = generation;
    listener.current = () => {
      if (lastStatus.current !== "anonymous") {
        generation.current++;
        update({
          status: "anonymous",
          notice:
            noticeRef.current ??
            (lastStatus.current === "pending_2fa" ? "pending_timeout" : "expired"),
        });
        noticeRef.current = undefined;
        return false;
      }
      return true;
    };
    return () => {
      listener.current = () => true;
      requests.current++;
    };
  }, [listener, update]);
  const refresh = useCallback(
    async (notice?: SessionNotice, options?: { background?: boolean }) => {
      noticeRef.current = notice;
      if (notice === "logged_out") setActiveSessionFlag(false);
      const token = ++generation.current;
      // Keep the current route mounted while refreshing after a successful credential change.
      if (!options?.background) update({ status: "loading" });
      const me = store.dispatch(
        api.endpoints.getMe.initiate(undefined, { forceRefetch: true, subscribe: false }),
      );
      const result = await me;
      if (generation.current !== token) return;
      noticeRef.current = undefined;
      if (isLocationError(result.error)) {
        // Wait for the next accepted fix; keep whatever the session already was.
        needsBootstrap.current = true;
        return;
      }
      needsBootstrap.current = false;
      if (result.data) {
        update({
          status: "active",
          epoch: ++epoch.current,
          agent: result.data,
          required: result.data.required,
          moneyBlockedUntil: result.data.moneyBlockedUntil,
        });
        return;
      }
      const error = result.error;
      if (
        error &&
        "status" in error &&
        error.status === 403 &&
        "data" in error &&
        typeof error.data === "object" &&
        error.data !== null &&
        "code" in error.data &&
        error.data.code === "TWO_FACTOR_REQUIRED"
      ) {
        const pending = await store.dispatch(
          api.endpoints.getPendingFactor.initiate(undefined, {
            forceRefetch: true,
            subscribe: false,
          }),
        );
        if (generation.current !== token) return;
        if (pending.data) {
          update({ status: "pending_2fa", methods: pending.data.methods });
          return;
        }
      }
      const errorStatus =
        error && typeof error === "object" && "status" in error ? error.status : undefined;
      const resolvedNotice =
        notice ?? (errorStatus === 401 && hadActiveSession() ? "expired" : undefined);
      update(
        resolvedNotice ? { status: "anonymous", notice: resolvedNotice } : { status: "anonymous" },
      );
    },
    [store, update],
  );
  const logout = useCallback(async () => {
    ++generation.current;
    setActiveSessionFlag(false);
    try {
      await store.dispatch(api.endpoints.logout.initiate({ body: null })).unwrap();
    } finally {
      store.dispatch(api.util.resetApiState());
      update({ status: "anonymous", notice: "logged_out" });
    }
  }, [store, update]);
  useEffect(() => {
    if (waitForLocation && fixAt === null) return;
    if (!needsBootstrap.current) return;
    void refresh(undefined, { background: false });
  }, [refresh, waitForLocation, fixAt]);
  const actions = useMemo(() => ({ refresh, logout }), [refresh, logout]);
  return (
    <SessionContext.Provider value={session}>
      <ActionsContext.Provider value={actions}>{children}</ActionsContext.Provider>
    </SessionContext.Provider>
  );
}
export function useSession(): Session {
  return useContext(SessionContext);
}
export function useSessionActions(): Actions {
  const actions = useContext(ActionsContext);
  if (!actions) throw new Error("Session actions are unavailable");
  return actions;
}
function Guard({ children, allow }: PropsWithChildren<{ allow: Session["status"] }>) {
  const msg = usePlatformMessages();
  const session = useSession();
  if (session.status === "loading")
    return (
      <p role="status" aria-busy="true">
        {msg.loadingSession}
      </p>
    );
  if (session.status === allow) return <>{children}</>;
  const to =
    session.status === "active" ? "/" : session.status === "pending_2fa" ? "/2fa" : "/login";
  return <Navigate to={to} replace />;
}
export function RequireAnonymous({ children }: PropsWithChildren) {
  return <Guard allow="anonymous">{children}</Guard>;
}
export function RequirePending({ children }: PropsWithChildren) {
  return <Guard allow="pending_2fa">{children}</Guard>;
}
export function RequireActive({ children }: PropsWithChildren) {
  return <Guard allow="active">{children}</Guard>;
}
