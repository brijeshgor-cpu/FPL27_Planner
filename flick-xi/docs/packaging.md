# Packaging Flick XI for app stores (Phase 5)

The game is a static PWA. It already installs from the browser ("Add to Home Screen") and plays offline. For the App Store and Google Play, wrap it rather than rewrite it.

## Recommended: Capacitor
1. `npm init -y && npm i @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android @capacitor/haptics`
2. `npx cap init "Flick XI" com.example.flickxi --web-dir www`, then copy `index.html`, `styles.css`, `manifest.webmanifest`, the icons and `src/` into `www/` (a two-line copy script; there is no build step).
3. `npx cap add ios && npx cap add android`, then `npx cap sync`.
4. Haptics: `audio.js` uses `navigator.vibrate`, which iOS Safari ignores. In the native shell, call `Haptics.impact({ style: 'light' })` instead (detect `window.Capacitor`).
5. Fonts: the game loads Inter from Google Fonts. For offline-first store builds, bundle the font files locally.
6. The service worker is skipped automatically on `capacitor://` (it only registers on `https:`), which is what native shells want.

## Store checklist
- Portrait only (the layout is portrait-first); safe areas are already handled with `env(safe-area-inset-*)`.
- Icons: `icon.svg`, `icon-192.png`, `icon-512.png`; generate the store sizes from `icon.svg`.
- Privacy: no accounts, no tracking, no network calls besides fonts. Data stays in local storage.
- Originality: all names, clubs, art and sounds are original; no third-party game branding.

## Accessibility status
- Keyboard play (`1`–`5`, arrows, Space, Esc), visible focus rings, 44 px touch targets.
- Screen-reader announcements for turns, goals and results (`#sr` live region); sheets are dialogs.
- Reduced motion (setting and OS preference), light and dark themes.
- Gap: aiming itself is visual. A fully non-visual mode would need spoken angle and distance to the ball and goal.
