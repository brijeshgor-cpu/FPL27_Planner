# Design system

## The idea

An atlas shows where things are. LifeAtlas shows **when** they are. One line stands for time everywhere: the next 12 months on Overview, the length of a contract on a record, the spine of the Timeline. The rest is type, space and hairlines.

- **No cards.** Rows are separated by hairlines. Only dialogs and inputs have a surface.
- **One accent.** Sage marks what you can act on and ordinary dates.
- **Amber and red always mean something,** and always come with an icon, words and a different marker shape (dot, diamond, square).
- **One large number per screen.**
- **Tap a value to change it.** From Overview: tap the record, tap the value.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | #F7F8F6 | #111412 | Page |
| `--surface` | #FFFFFF | #1B201D | Inputs, dialogs |
| `--ink` | #202522 | #F1F3F1 | Text |
| `--soft` | **#626A65** | #969F99 | Secondary text |
| `--accent` | #527C69 | #91B5A1 | Buttons, markers |
| `--accent-ink` | **#46705D** | #91B5A1 | Accent-coloured text |
| `--line` | #E5E8E5 | #2C342F | Dividers |
| `--edge` | #868F89 | #6D7771 | Input borders |
| `--warn` | #875500 | #DFAF62 | Approaching |
| `--bad` | #A3423A | #E59289 | Passed, destructive |

**Two changes from the brief.** Secondary text #737B76 has a contrast of 4.09:1 on the page colour, and #527C69 as small text has 4.43:1. Both miss the 4.5:1 minimum the brief's accessibility section calls for. The bold values are the same hues, slightly darker. The original accent is still used for buttons and markers.

## Type

System font (San Francisco on Apple devices), with Inter as the next choice. Figures use equal-width digits.

| Role | Size | Weight |
|---|---|---|
| Main figure | 44–60 px | 600 |
| Page title | 28 px | 650 |
| Section title | 17 px | 600 |
| Body | 16 px | 400 |
| Secondary | 14 px | 400 |

## Layout

- Phone and tablet: bottom bar, 20 px side margins, rows at least 60 px high, touch targets at least 44 px.
- From 900 px: sidebar. From 1080 px: two columns, with dates and history on the right.
- Overview order on a phone: total, next 12 months, needs attention, pinned, coming up.
- Movement: dialogs rise 8 px. Nothing moves if the device asks for reduced motion.

## Words

Plain, UK English, sentence case. Buttons say what they do. Amounts are "recorded" or "last time" where they are not a forecast.
