// Separate SQLite file for end-to-end tests (relative to prisma/schema.prisma).
process.env.DATABASE_URL = 'file:./e2e.db';
process.env.JWT_SECRET = 'e2e-secret';
