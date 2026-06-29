# Final Release Checklist

## A. Clean Main Branch

1. `git checkout main`
2. `git pull --ff-only`
3. `git status` must be clean.

## B. Reproducible Validation (Run in this order)

### Backend

```bash
cd server
npm run lint
npm run test -- --runInBand
npm run prisma:generate
DATABASE_URL="postgresql://admin:password123@localhost:5432/skill_tree_dev?schema=public" npx prisma migrate deploy
DATABASE_URL="postgresql://admin:password123@localhost:5432/skill_tree_dev?schema=public" npx tsx prisma/seed.ts
DATABASE_URL="postgresql://admin:password123@localhost:5432/skill_tree_dev?schema=public" npm run test:e2e -- --runInBand
npm run test:cov -- --runInBand
```

### Frontend

```bash
cd ../client
npm run lint
npm run test
npm run build
```

### Collaboration

```bash
cd ../server
npm run test:collab:suite
```

## C. Submission Assets

1. Final report PDF (>=15 pages + appendix).
2. Replication package (README setup/run/test instructions).
3. Demo video (2-4 minutes).
4. Evidence appendix screenshots:
   - CI green run
   - coverage table
   - collab suite output
   - PR traceability list

## D. Tag and Release

```bash
git checkout main
git pull --ff-only
git tag -a v1.0.0-final -m "Final submission release"
git push origin v1.0.0-final
```

Then create GitHub release from `v1.0.0-final` with notes from:

- `docs/final/RELEASE_NOTES_v1.0.0-final.md`

## E. Final Sanity

1. `README.md` matches actual env/test workflow.
2. All report appendix links open correctly.
3. Team contribution slide prepared for Q&A.
