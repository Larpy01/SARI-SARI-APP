# Plan 3: what you do to turn on Cash and load

Do `plan-2b-your-steps.md` first and check that syncing works on your real devices.

1. In Neon, make a branch of your main database, for example `before-money`.
2. Run `npm run db:migrate`. It applies `004_money_tables.sql`.
3. Deploy. The server must be updated before any device: an old server refuses the new records for good.
4. On **every** device, open the app and tap **Update** when it offers. A device still on the old copy stops receiving anything once any money record is saved, until it updates.
5. Only then, sign in as the owner, open **Cash and load**, count the cash and save it. The first count is the starting amount.

Then, as the owner:

6. **Settings → Money:** check the fee charts for GCash and Maya, and set your load discount.
7. **Cash and load → Cash-in / out:** save the balance of each wallet.
8. **Cash and load → Load:** save your load balance.

Expected cash and balances are only as fresh as the last sync of each device.
