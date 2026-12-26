# Plan 2A, Tasks 8 to 11: what you do

These tasks add the screens: sign-in, first-owner setup, Settings (account, users, devices).
You can try all of them on your own computer today, with a throwaway test server. The real
Neon setup is Task 12.

## Once: apply the update

1. Stop the dev server if it is running (click the terminal, press Ctrl+C).
2. Extract the zip over your project folder (the one with `package.json`). Choose Replace.
3. In the VS Code terminal run `npm install`. One small tool was added (`tsx`, it runs the local test server).

## Check each task

| Task  | What it is                                      | Command                                                                                                 | You should see          |
| ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------- |
| 8     | The app's connection to the API, stored sign-in | `npx vitest run src/api/client.test.ts src/session/store.test.ts`                                       | `13 passed` (7 + 6)     |
| 9     | Sign-in and first-owner screens                 | `npx vitest run src/session/SessionProvider.test.tsx src/App.test.tsx`                                  | `22 passed` (8 + 14)    |
| 10    | Settings tab, account panel                     | `npx vitest run src/ui/AccountPanel.test.tsx src/ui/Shell.test.tsx`                                     | `11 passed` (7 + 4)     |
| 11    | Users and Devices panels                        | `npx vitest run src/ui/UsersPanel.test.tsx src/ui/DevicesPanel.test.tsx src/ui/SettingsScreen.test.tsx` | `13 passed` (7 + 4 + 2) |
| extra | App and server agree                            | `npm run test:server -- server/src/clientContract.test.ts`                                              | `6 passed`              |

Everything at once: `npm test`. You should see 25 files and 160 tests, then 10 files and 70 tests, all passing.

## Try the screens on your computer

You need two terminals in VS Code (Terminal, New Terminal, then the split icon).

1. Terminal 1: `npm run dev:server`. It prints "Local test server ready on http://localhost:8787"
   and "Setup code for the first owner: dev-setup-code". Leave it running.
2. Terminal 2: `npm run dev`. Open http://localhost:5173.
3. You see **Set up your store**. Fill in: setup code `dev-setup-code`, your name, a username
   (3 or more letters or digits), a password (8 or more characters), the password again. Press
   Create owner account.
4. The app opens. Your earlier test products and sales are still there (they live in the browser).
5. Open the new **Settings** tab (it is the fifth button).

Things to try, in this order:

- **Account:** your name, role (Owner), and this device's name and 4-letter code are shown.
  Change your password: a wrong current password is refused; a new password under 8 characters is refused.
- **Users, add a cashier:** name `Ana Reyes`, username `ana`, password `ana-pass-123`. She appears in the list.
  Try adding `ANA` again: it says the username is taken.
- **Users, Reset password** on Ana, and **Deactivate**. There is no Deactivate button on your own row.
- **Sign out** (Account panel). The sign-in screen appears. Your products are still there after you sign back in.
- **Sign in as Ana** (log out first). Her Settings tab has only the Account panel. Her Sales tab has no
  "Allow selling at zero stock" switch, and no Void buttons. In Products, an existing product's price and cost boxes are greyed out.
- **Wrong password 5 times**, then the right one: it says to wait 15 minutes. Sign in as the owner instead, open Settings, Users, Reset password for Ana to unlock her.
- **Devices** (owner): this browser shows as "Browser" with "This device". Sign in as Ana from a private window
  (a different browser profile counts as a new device) and Block that device from the owner's window: the private window shows
  "The server no longer accepts this sign-in" the next time you reload it, and still works locally.
- **Offline:** with the app open and signed in, stop Terminal 1 with Ctrl+C and reload the page.
  It still opens, signed in. (The first sign-in on a device needs the server.)

To start over with an empty test server, stop it and delete the `.devdata` folder in your project.
That does not touch your products and sales, which live in the browser.

## Notes

- The test server uses a small database on your computer, not Neon, and a made-up setup code. It is only for trying things.
- On your real app (iPhone, iPad) nothing changes until Task 12, when we put the server online.
- Events recorded from now on carry your real user id. Events from before this update carry the user id `local-owner`.
  Plan 2B decides what to do with those before syncing.
