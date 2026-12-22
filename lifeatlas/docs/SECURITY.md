# Security design and threat model

Version 0.1.0. Written by the developer and tested automatically. **Not independently audited.**

## How it works

```
master password ──PBKDF2-SHA-256, 600,000 rounds, 32-byte salt──▶ key-encryption key (KEK)
random 256-bit data key (DEK) ◀──AES-256-GCM key wrap── KEK
each item (record + its history, settings, draft) ──AES-256-GCM with the DEK, new 96-bit nonce──▶ IndexedDB
```

| Decision | Reason |
|---|---|
| Two keys instead of one | Changing the password re-wraps one key in a single transaction. Records are not rewritten, so a crash can't leave them half converted. |
| Key can't be exported | After unlocking, the page can use the DEK but can't read its bytes. A short-lived exportable copy exists only when creating a vault or changing the password. |
| Item id and vault id are authenticated | Ciphertext can't be swapped between records or vaults. |
| Key settings are authenticated and bounded | Fewer than 600,000 rounds, or an absurdly high number, is refused. |
| Padding to 1 KB steps | Record size gives away less. |
| Format version on everything | A later version can move to Argon2id or a new layout. |
| Only Web Crypto | No third-party cryptography to vet or keep patched. |

**Stored unencrypted:** random item ids, the fixed ids `settings` and `draft`, the salt and key settings, vault creation date, failed-attempt count, and the colour theme. So someone with the device files can tell that a vault exists, roughly how many records it has, and whether a draft exists.

**Never stored:** the password, the KEK, the unwrapped DEK, search terms, or readable records.

## Backups

One encrypted file containing the wrapped key and a single encrypted copy of everything except drafts. Its date and key settings are authenticated. Restoring first decrypts and checks the whole file, shows its date and contents, and replaces the vault in one transaction only after confirmation. A backup opens with **the password in use when it was made**.

## What it is designed to stop

| Threat | Defence | Tested |
|---|---|---|
| Lost or copied device storage | Encryption; slow key derivation | Yes, including a scan of the browser profile on disk |
| Someone picks up an unlocked phone | Locks when unused, in the background and on reopening; page content is removed | Yes |
| Guessing at the lock screen | 3 tries, then 5 seconds doubling to 5 minutes, kept across reloads | Yes |
| Damaged or altered records and backups | Authenticated encryption; damage is reported | Yes |
| Script hidden in a record or backup | Text is only inserted as text; strict Content Security Policy; Trusted Types; only http(s) links | Yes |
| Data sent elsewhere | No network code; policy allows this origin only | Yes, every request checked |
| Supply-chain attack | No runtime dependencies | Source rule in the tests |

## What it can't stop

- **A weak password.** Attempt delays only work on the lock screen. Someone with a copy of the storage or a backup can guess offline as fast as their hardware allows. Password length is the real protection.
- **A tampered copy of the app.** Whoever controls the hosting can serve code that captures the password. This is the main weakness of any browser vault, and the main argument for the native app.
- **Malware, a hostile browser extension, or anyone with control of an unlocked device.**
- **Memory inspection.** Locking drops every reference to decrypted data, but JavaScript can't force memory to be wiped.
- **Rollback.** Someone able to write to the device's storage could replace a record with an older encrypted copy, or delete it, without being detected.
- **Old backups after a password change.** They still open with the old password, and the data key itself is not replaced.
- **Forgotten passwords.** There is no recovery route or backdoor.

## Hosting

**Use an origin that serves nothing else.** On GitHub Pages every project of an account shares one origin (`name.github.io`). Script on any of those sites could read the encrypted vault, delete it, or put up a convincing fake unlock screen. Pages also can't send security headers. A `<meta>` policy covers most rules, but not `frame-ancestors` (clickjacking).

Recommended: a dedicated domain on a host that supports headers, with

```
Content-Security-Policy: (the policy in index.html); frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
```

GitHub Pages is fine for the demo.

## Decisions for the reviewer

1. **PBKDF2 or Argon2id.** Argon2id resists graphics-card guessing better, but needs a WebAssembly or JavaScript dependency and a looser script policy. PBKDF2 is native. The format supports switching. Suggested: stay with PBKDF2 for the web version, and use Argon2id in the native app.
2. **Rollback detection.** An encrypted list of record versions would catch replaced or deleted records. Suggested for Phase 2.
3. **Replacing the data key** on password change, as a separate "my password was exposed" action. Suggested for Phase 2.
