# Forgot a password

## A cashier forgot hers (or got locked out)

The owner opens **Settings, Users**, presses **Reset password** next to her name, and types a new
password for her. This also unlocks her if she was locked by too many wrong tries.

## The owner forgot hers (or the username)

The owner's password cannot be reset from inside the app, so there is a command for it. You run it on the
computer that has the project, in the VS Code terminal. Nobody else can run it, because it needs the secret
database address.

### The real store

1. Check that a file named `.env` exists in the project folder (the folder with `package.json`) and
   contains a line `DATABASE_URL=...` with your Neon connection string. (We create this in Task 12.)
   If the command says `.env: not found`, that file is missing.
2. Run: `npm run owner:reset`
3. It shows the real database it will change and lists the accounts, for example:
   `maria  (Maria Santos, Owner)`. That also tells you the username if you forgot it.
4. Press Enter to accept the suggested username, or type another.
5. Type the new password (8 or more characters). **Nothing shows while you type. That is normal.**
   Type it again. Then type `yes` to confirm.
6. It says `Done.` Now sign in with the new password.

What it does: sets the new password, removes a lock from too many wrong tries, switches the account on if it
was deactivated, and signs that account out on every device. A device that was signed in keeps all its store
data, shows "The server no longer accepts this sign-in", and signs in again with the new password.

### The throwaway test server on your computer

1. Stop the test server first (Ctrl+C in the terminal running `npm run dev:server`).
2. Run: `npm run owner:reset:local`
3. Answer the same questions. Then start the test server again.

## Keep in mind

- The `.env` file is a key to your store's data. Do not send it to anyone or put it online.
  Git ignores it on purpose, so it is never uploaded.
- It is a good idea to write the owner's username and password on paper and keep it somewhere safe at home.
