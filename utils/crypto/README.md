# Crypto

The mini-program runtime has no WebCrypto. `sha256.js` is a vendored, dependency-free SHA-256 + HMAC (FIPS 180-4 / RFC 2104), verified against the published vectors in `sha256.test.js`.

| Export | Purpose |
|--------|---------|
| `sha256Hex(str)` | lower-case hex digest of a UTF-8 string |
| `hmacSha256Hex(key, message)` | HMAC, keys longer than one block hashed first |
| `utf8Bytes(str)`, `sha256Bytes(bytes)`, `toHex(bytes)` | the building blocks |

Used by `utils/services/rolling-code.js`. Narrow on purpose: nothing clever.
