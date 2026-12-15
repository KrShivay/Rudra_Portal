export const SDK_PATHS = {
  partnerSessions: "/sessions",
  configBrand: "/config/v1/brand",
  configJourneys: "/config/v1/journeys",
  configJourneyById: "/config/v1/journeys/:id",
  optionsBySource: "/options/v1/:sourceId",
  lookupPincode: "/lookups/v1/pincodes/:pincode",
  lookupIfsc: "/lookups/v1/ifsc/:ifsc",
  filesUpload: "/files/v1",
  formSubmit: "/forms/v1/submissions/:journeyId",
  locationTrail: "/location/v1/trail",
  i18nLocales: "/i18n/v1/locales",
  i18nPackByLocale: "/i18n/v1/packs/:locale",
} as const;
