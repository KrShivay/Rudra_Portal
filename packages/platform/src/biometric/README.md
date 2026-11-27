# Biometric capture

Use `useBiometricCapture()` in the DMT e-KYC or AePS flow. Pass its return value as the `biometric` prop to `BiometricCapturePanel`, together with the capture `options` and a trusted `installHref` for the portal's RD service installation guide. Detect after a user action, then capture with the environment and WADH supplied by the flow. A reported score below 40 returns `POOR_QUALITY` by default. Pass `minQuality` to apply a flow-specific threshold. Devices that omit the optional score return `qScore: null`. The Mantra iris builder always requests one iris record and zero fingerprint records.

For custom controls, call `useBiometricCapture()` directly and use its `BiometricCapture` result to render status and call `detect()`, `capture(options)` and `reset()`.

## Browser requirements

- Use an HTTPS portal and install and start the vendor RD service on the agent's machine. The browser calls `http://127.0.0.1` directly. Chrome 142 and later can require Local Network Access or Loopback network permission. Allow it for the portal and retry detection if the first scan timed out. [Chrome Local Network Access guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)
- Cross-origin `RDSERVICE` and `CAPTURE` requests need an `OPTIONS` CORS response from the RD service. The service must allow the portal origin, both methods, and `Content-Type` for capture. Chrome's earlier Private Network Access experiment added a preflight with `Access-Control-Request-Private-Network: true` and expected `Access-Control-Allow-Private-Network: true`. Current Chrome uses the permission prompt plus standard CORS. [Chrome Private Network Access preflight](https://developer.chrome.com/blog/private-network-access-preflight)
- Keep the portal's API, remote manifest and Firebase origins in `connect-src`. Include these RD service sources, already present in the portal header template.

```text
http://127.0.0.1:11100 http://127.0.0.1:11101 http://127.0.0.1:11102 http://127.0.0.1:11103 http://127.0.0.1:11104 http://127.0.0.1:11105 http://127.0.0.1:11106 http://127.0.0.1:11107 http://127.0.0.1:11108 http://127.0.0.1:11109 http://127.0.0.1:11110 http://127.0.0.1:11111 http://127.0.0.1:11112 http://127.0.0.1:11113 http://127.0.0.1:11114 http://127.0.0.1:11115 http://127.0.0.1:11116 http://127.0.0.1:11117 http://127.0.0.1:11118 http://127.0.0.1:11119 http://127.0.0.1:11120
```

## Data handling

Keep the encrypted PID XML opaque and in memory only. Submit it to the BFF over HTTPS for the current verification or transaction. Call `reset()` after submission or cancellation and release any references held by the caller. Keep PID data out of logs, error reports, telemetry, URLs, browser storage and persisted application state. Discovery remembers only the last successful port in memory and rechecks it before use. Display the module's fixed error text and treat vendor diagnostics as untrusted.
