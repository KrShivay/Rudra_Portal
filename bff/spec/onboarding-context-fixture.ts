export const deviceContext = {
  device: {
    androidId: "fictional_android_1",
    installId: "3242147e-1d06-4651-9c11-64c496924161",
    manufacturer: "Samsung",
    model: "Galaxy; A53",
  },
  app: { package: "dev.rd.onboarding.demo", version: "1.0.0+1", sdkVersion: "0.1.0" },
  os: { name: "android", release: "14", apiLevel: 34 },
  network: { type: "cellular", carrier: "Fictional Mobile" },
  geo: {
    latitude: 28.613939,
    longitude: 77.209023,
    accuracyM: 12,
    fixAt: "2026-12-02T11:40:00.000Z",
    mock: false,
    precision: "precise",
  },
  geocode: {
    line: "11 Rue de l’École, New Delhi",
    subLocality: null,
    locality: "New Delhi",
    district: "New Delhi",
    state: "Delhi",
    pincode: "110001",
    country: "India",
  },
} as const;

export const contextHeaders = {
  "x-device-id": deviceContext.device.androidId,
  "x-install-id": deviceContext.device.installId,
  "x-app": "dev.rd.onboarding.demo@1.0.0+1;sdk=0.1.0",
  "x-device": "Samsung;Galaxy%3B%20A53",
  "x-os": "android;14;34",
  "x-network": "cellular;Fictional%20Mobile",
  "x-geo": `28.613939;77.209023;12;${Date.parse(deviceContext.geo.fixAt)};0;precise`,
  "x-geo-address": encodeURIComponent(deviceContext.geocode.line),
};
