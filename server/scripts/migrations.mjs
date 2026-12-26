/**
 * Decides which migration files still need to run. Plain JavaScript so `node` can run the
 * migrate script without a build step.
 * @param {string[]} files   every .sql file in server/migrations
 * @param {string[]} applied names already recorded in schema_migrations
 * @returns {string[]} the files to run now, in name order
 */
export function planMigrations(files, applied) {
  const sorted = [...files].sort()
  for (const name of applied) {
    if (!sorted.includes(name)) {
      throw new Error(`Migration ${name} was applied before, but its file is missing`)
    }
  }
  const pending = sorted.filter((f) => !applied.includes(f))
  const lastApplied = [...applied].sort().at(-1)
  if (lastApplied !== undefined) {
    const early = pending.find((f) => f < lastApplied)
    if (early) {
      throw new Error(`Migration ${early} sorts before ${lastApplied}, which was applied already`)
    }
  }
  return pending
}
