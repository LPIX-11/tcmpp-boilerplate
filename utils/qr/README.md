# QR

A vendored, dependency-free QR encoder and two renderers that draw the same geometry.

| File | Export | Purpose |
|------|--------|---------|
| `index.js` | `qrMatrix(text)` | The encoder: byte mode, ECC M, versions 1–6 (14 / 26 / 42 / 62 / 84 / **106** chars). Verified module-for-module against a reference implementation. |
| `render.js` | `qrRenderModel`, `mixHex`, `QR_DARK` | Module-space geometry: dark modules outside the finders, the three eyes, a 0→1 diagonal sweep |
| `svg.js` | `qrSvg`, `qrSvgDataUri` | The code as ONE `<image>` (base64 SVG — the device needs base64, never percent-encoding). Options: `ink`, `shape` (round/square/dot/vbar/hbar/leaf), `eye`. |
| `view.js` | `qrViewModel` | Percent-positioned WXML dots + three-layer eyes, the fallback when the image fails |

```javascript
import { qrSvgDataUri } from '../../utils/qr/svg';
this.setData({ qrSrc: qrSvgDataUri('BI-2026X7K9Q4') });
```
```xml
<view class="qr"><image class="qr__image" src="{{ qrSrc }}" mode="aspectFit" /></view>
```

Keep a quiet zone around the code and never restyle the eyes with a CSS border. Never put more than 106 characters in a payload; past 42 the code is drawn in plain square modules, whatever shape was asked, so it still decodes at pass size.

## See Also

- [Device & Security](../../docs/19-device-and-security.md) — rolling codes
