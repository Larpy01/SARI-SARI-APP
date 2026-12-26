import { planMigrations } from '../scripts/migrations.mjs'

describe('planMigrations', () => {
  it('returns everything, in name order, when nothing has been applied', () => {
    expect(planMigrations(['002_b.sql', '001_a.sql'], [])).toEqual(['001_a.sql', '002_b.sql'])
  })

  it('returns only what is not applied yet', () => {
    expect(planMigrations(['001_a.sql', '002_b.sql'], ['001_a.sql'])).toEqual(['002_b.sql'])
    expect(planMigrations(['001_a.sql'], ['001_a.sql'])).toEqual([])
  })

  it('refuses an applied migration whose file is gone', () => {
    expect(() => planMigrations(['002_b.sql'], ['001_a.sql', '002_b.sql'])).toThrow(/001_a\.sql/)
  })

  it('refuses a new file that sorts before one already applied', () => {
    expect(() => planMigrations(['001_a.sql', '002_b.sql'], ['002_b.sql'])).toThrow(/001_a\.sql/)
  })
})
