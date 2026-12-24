import { configureStore, createReducer, createAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";
import { emptyApi, passwordRequired, sessionEnded } from "./api/base-api";
import type { GetAdminAuthV1MeApiResponse as Profile } from "./api/generated-api";

export const signedIn = createAction<Profile>("session/signedIn");
const session = createReducer({ profile: undefined as Profile | null | undefined }, (builder) =>
  builder
    .addCase(signedIn, (state, { payload }) => {
      state.profile = payload;
    })
    .addCase(sessionEnded, (state) => {
      state.profile = null;
    })
    .addCase(passwordRequired, (state) => {
      if (state.profile) state.profile.mustChange = true;
    }),
);

export const createAdminStore = (adminApiUrl: string) =>
  configureStore({
    reducer: { session, [emptyApi.reducerPath]: emptyApi.reducer },
    middleware: (defaults) =>
      defaults({ thunk: { extraArgument: adminApiUrl } }).concat(emptyApi.middleware),
    devTools: false,
  });

type Store = ReturnType<typeof createAdminStore>;
export const useAdminDispatch: () => Store["dispatch"] = useDispatch;
export const useProfile = () =>
  useSelector((state: ReturnType<Store["getState"]>) => state.session.profile);
