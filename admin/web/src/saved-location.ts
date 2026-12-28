import type { GetAdminCreditV1RequestsByIdApiResponse as CreditRequest } from "./api/generated-api";
import { formatIstDateTime } from "./forms";
import type { messages } from "./messages";

/** KeyValueList rows for the device location saved with a record. */
export function savedLocationRows(
  geo: CreditRequest["geo"],
  m: typeof messages,
  copyTestId?: string,
) {
  const coordinates = geo ? `${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)}` : undefined;
  return [
    {
      label: m.savedLocation,
      value: geo ? `${coordinates} (±${geo.accuracyM} m)` : m.locationNotRecorded,
      copyText: coordinates,
      copyTestId,
    },
    ...(geo
      ? [
          { label: m.locationFixAt, value: formatIstDateTime(geo.fixAt) },
          { label: m.locationPrecision, value: m.precisions[geo.precision] },
          { label: m.mockLocation, value: geo.mock ? m.yes : m.no },
        ]
      : []),
  ];
}
