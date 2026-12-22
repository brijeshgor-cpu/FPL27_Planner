# Test results

Version 0.1.0, 22 December 2026. Node 22 and Chromium on Linux.

| Suite | Result | Covers |
|---|---|---|
| `npm test` | 35 of 35 pass | Encryption, wrong passwords, unique nonces, damage, delays, password change, locking, backup and restore, fields, history, payments, dates, reviews, search, source rules |
| `node test/e2e.cjs security` | 18 of 18 pass | The same promises in a real browser: storage and disk scans, hostile input, several tabs, drafts, restoring on a second browser profile, offline use, network requests, logs |
| `node test/e2e.cjs layout` | 12 of 12 pass | 11 screens at 5 sizes from 320 px, light and dark: no sideways scrolling and no axe-core 4.10 WCAG 2.2 AA violations |

Speed: 1,000 records unlock in about 0.2 seconds after key derivation, and search takes about 4 ms (Node, on the test machine).

To include the accessibility scan, install axe-core outside this folder and set `AXE=/path/to/axe.min.js`.

## Not tested

- **Safari, iPhone and iPad.** Every browser result is Chromium. Check locking in the background, file selection, storage after a week unused, and adding to the Home Screen on a real device before Phase 2 ends.
- Screen readers by hand. Automated scans find only some problems.
- Storage running out part-way through a save.
- An independent security review.
