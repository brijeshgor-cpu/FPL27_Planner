# Known limitations

## Platform

- **iPhone and iPad may delete the vault.** Safari can remove a website's stored data after 7 days without a visit. Adding LifeAtlas to the Home Screen avoids that rule, but the Home Screen app has its own storage, separate from Safari. Add it first, then create the vault there. Keep backups either way.
- **No background reminders.** A web app without a server can't reliably notify you while closed. Dates show when you open the app. Dependable reminders need the native app.
- The phone may capture its app-switcher picture before the page is hidden.
- Date boxes follow the device's region, so a device set to US English shows month first there. Everywhere else is UK format.
- An edit typed in the last 0.2 seconds before the browser closes may be missing from the recovered draft.

## Not built yet

| Phase | Missing |
|---|---|
| 2 | Editing or deleting single history entries; reusable custom templates; managing categories; multiple-choice, duration and date-with-time fields; choosing categories at setup; readable export; rollback detection |
| 3 | Guided renewals; snooze and several reminders per date; calendar view; upcoming actual payments and expensive months; change in commitments since last period; estimated and confirmed costs |
| 4 | Written insights; out-of-date checks; linked records and dates; Overview customisation; compact layout |
| 5 | Attachments |
| 6 | Native app, Face ID, notifications, widgets |

## Behaviour to know about

- Double counting is prevented by ticking "Already counted in another record". It isn't detected.
- A year is 52 weekly payments, so weekly costs are understated by about 0.3%.
- 29 February birthdays show on 28 February in other years.
- Hiding amounts masks money fields only. It doesn't mask amounts typed in notes or names, or values open for editing.
- If the same record is edited in two tabs, the last save wins. Values it replaces are kept in history.
