const POSTGRES_URL = /^postgres(?:ql)?:\/\//i;

export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.DATABASE_URL;
  if (value === undefined || value.trim() === '') {
    throw new Error(
      'DATABASE_URL is not set. Set it to a PostgreSQL connection string before starting the API.',
    );
  }

  const connectionString = value.trim();
  if (!POSTGRES_URL.test(connectionString)) {
    throw new Error(
      'DATABASE_URL must be a PostgreSQL connection string starting with postgresql://.',
    );
  }

  return connectionString;
}
