# Plan 2B: what you do to turn on syncing

The code is written and tested on a computer. Nothing has run on your Neon database or on a real iPhone or iPad yet.

## Once, before deploying

1. Back up the database in Neon (make a branch of your main database, for example `before-sync`).
2. Run `npm run db:migrate` against the real database. It adds the `events`, `photos`, `products`, `stock` and `stock_movements` tables.
3. Deploy.

## On every phone and tablet, before adding real products

What is on a device now is test data, so it is never sent. The app says so until you do this.

1. Sign in as the **owner** (the cashier cannot do this step).
2. Open **More / your name → Settings → Sync**.
3. Tap **Download backup**, type `DELETE`, then tap **Start fresh**.
4. Sign out, and let the cashier sign in if it is their device.

Add your real products only after every device has done this.

## Check it works

1. Add a product on one device, tap **Sync now**, then tap **Sync now** on the other. It should appear.
2. Turn one device offline, make a sale, turn it back on. The sale should reach the other device.

## Watch the free limits

- Cloudflare: push about 50 sales and read the CPU time of the Worker. The free limit is 10 ms per request. If it goes over, tell me and I will make the batches smaller.
- Neon: after a week, read the compute hours. The free plan allows 100 per project per month.

## Things to know

- A device syncs when the app opens, when the connection returns, and at :00, :10, :20 and so on while it is open.
- A cashier's records wait on the device until that cashier is signed in.
- Keep every device on automatic date and time.
- Do not edit `products` or `stock` by hand in Neon. The devices will not see it.
- To restore: sign in as the owner, Settings → Sync → **Restore from a backup**, pick the file, then **Restore these records**. It only adds what the device is missing. It does not rebuild the Neon database: for that, use a Neon branch or restore.
- A backup holds only what was on that device when you downloaded it. Download one regularly.
- Backups downloaded with an earlier copy of the app cannot be restored.
