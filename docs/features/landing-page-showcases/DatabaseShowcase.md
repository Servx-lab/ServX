# Database Showcase

**Files:** in `apps/web/src/features/auth/landing/showcases/`. `DatabaseShowcase.tsx` runs the steps; `DatabasePipelineUI.tsx` draws the three columns and the cursor.

## Sequence
Add a database → pick a provider → fill in the connection string → connect → rename → search by column. MongoDB, PostgreSQL and Firebase take turns.

## 3D model
A stack of four discs. One lights up and starts turning for each database that connects.

## Shared behaviour
See [the landing page](../../web/auth/landing.md) for how showcases are framed, played, paused and tied to their 3D model.
