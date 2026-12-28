function normalizeDatabaseIdentity(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid database URL: ${rawUrl}`);
  }

  // Strip Neon's "-pooler" suffix so pooled and direct URLs resolve to the same DB
  const hostname = parsed.hostname.toLowerCase().replace(/-pooler(?=\.)/, "");
  const port = parsed.port || "5432";
  const dbName = parsed.pathname.replace(/^\/+/, "");

  return `${hostname}:${port}/${dbName}`;
}

function assertSafeTestDatabase(testUrl, mainUrl) {
  if (!testUrl || !testUrl.trim()) {
    throw new Error(
      "SAFETY ABORT: TEST_DATABASE_URL is missing. Point it to a separate Neon test branch."
    );
  }

  const testIdentity = normalizeDatabaseIdentity(testUrl);

  if (mainUrl && mainUrl.trim()) {
    const mainIdentity = normalizeDatabaseIdentity(mainUrl);
    if (testIdentity === mainIdentity) {
      throw new Error(
        `SAFETY ABORT: TEST_DATABASE_URL resolves to the same database as NEON_URI (${testIdentity}). Refusing to run tests.`
      );
    }
  }

  return testIdentity;
}

module.exports = { normalizeDatabaseIdentity, assertSafeTestDatabase };
