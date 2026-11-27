# Core API contract

`openapi.json` describes the Core v1 HTTP API for implementers and consumers.
It is generated from [the Core contract](../../bff/src/core/contract/); never edit it by hand.

From the repository root, regenerate it with:

```sh
cd bff && command pnpm exec node --import tsx scripts/core-openapi.ts
```

Check that it is current with:

```sh
cd bff && command pnpm exec node --import tsx scripts/core-openapi.ts --check
```

The [contract test suite](../../bff/spec/core-contract.spec.ts) can target any implementation
using `CORE_CONTRACT_BASE_URL`. See the [Java review document](../../docs/CORE_CONTRACT.md).
