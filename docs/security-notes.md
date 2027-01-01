# Security, passwords and styles: what was changed, what is left

## Changed

- Five wrong passwords now lock the account even when many guesses arrive at once.
- Changing your own password has the same limit.
- New passwords need 8 or more characters with an uppercase letter, a number and a symbol. Common words dressed up to pass (such as `Password1!`) and the username are refused. Existing passwords keep working, because sign-in does not check these rules.
  - This was the owner's choice. NIST SP 800-63B-4 and OWASP advise against character-type rules and prefer longer passwords.
- The 72 limit is counted in bytes (ñ and emoji take more than one).
- The app sends security headers (`public/_headers`), so other sites cannot frame it and only its own scripts run.
- Password fields have a "Show password" box.
- Loading placeholders show when something takes more than 0.2 seconds.
- Warning and alert colors are named once at the top of `src/ui/ui.css`.

## Not changed (decide later)

- Anyone who knows a username can lock that account for 15 minutes by guessing. A rate limit in Cloudflare on `/api/auth/login` reduces this.
- A cashier's device receives product cost prices during sync, although the screens may not show them.
- Signing out without internet forgets the sign-in on the device, but the server still accepts that token until it expires (90 days). Revoke the device from Settings if a phone is lost.
- `npm audit` reports issues in development tools only (`npm audit --omit=dev` reports none).
- The main app file is about 540 kB. Loading Reports and Overview only when opened would make the first load faster.
- `src/ui/CartPanel.tsx` is not used and can be deleted.
