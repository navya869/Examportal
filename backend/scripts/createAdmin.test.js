const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { hasValidPasswordHash } = require("./createAdmin");

test("admin setup accepts valid bcrypt hashes and rejects missing or invalid passwords", async () => {
  const hash = await bcrypt.hash("test-admin-password", 4);

  assert.equal(hasValidPasswordHash(hash), true);
  assert.equal(hasValidPasswordHash(undefined), false);
  assert.equal(hasValidPasswordHash("plaintext-password"), false);
  assert.equal(hasValidPasswordHash("$2b$12$incomplete"), false);
});
