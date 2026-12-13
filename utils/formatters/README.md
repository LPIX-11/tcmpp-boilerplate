# Formatters

Pure functions for display formatting, in the JS thread (WXS filters cover the view thread).

**Hand-rolled on purpose.** TCMPP webviews do not reliably carry the fr locale data, so `Intl` and `toLocaleDateString` silently answer English month names and comma grouping on some devices — and a kickoff time or a price is not something to discover was wrong on a customer's phone.

## Dates (`date.js`) — French

| Function | Example |
|----------|---------|
| `parseApiDate(value)` | naive ISO (`2026-09-05T19:00:00`, 5–9 fractional digits tolerated) → local `Date`, or `null` |
| `formatTime(value)` | « 19:00 » |
| `formatCardDate(value)` | « Ven. 5 sept. · 19:00 » |
| `formatLongDate(value)` | « Vendredi 5 septembre 2026 » |
| `formatDayMonth(value)` | « 27 sept. » |
| `dateTile(value)` | `{dow: 'SAM', day: '26', mon: 'SEPT', time: '19:00'}` |
| `startOfDay(date)`, `daysFromNow(value, now)` | day arithmetic anchored on local midnight |

## Money (`money.js`) — XOF

| Function | Example |
|----------|---------|
| `formatXOF(amount, {code})` | « 2 000 F », « 2 000 XOF », '—' for non-numbers (no-break spaces) |
| `formatPrice(amount)` | « Gratuit » for 0, else `formatXOF` |
| `parsePrice(formatted)` | `2000` |

Render amounts with `font-variant-numeric: tabular-nums`.

## Strings (`index.js`)

| Function | Example |
|----------|---------|
| `truncate(str, maxLength?)` | « Un long texte… » |

## Usage

```javascript
import { formatCardDate, formatXOF, truncate } from '../../utils/formatters/index';
```

## See Also

- [WXS Filters Guide](../../docs/10-wxs-filters.md) — View-thread formatting
