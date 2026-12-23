import { validateEnvironment } from "../src/config/environment";
const base = {
  DATABASE_URL: "postgresql://chtaw_test:unused@127.0.0.1:1/chtaw_test_000000000000",
  JWT_ACCESS_SECRET: "test-access".repeat(8),
  JWT_REFRESH_SECRET: "test-refresh".repeat(8),
  CORS_ORIGINS: "http://127.0.0.1:3001",
};
describe("Explicit reverse proxy trust", () => {
  it("trusts no proxy by default", () => expect(validateEnvironment(base).TRUSTED_PROXY_IPS).toEqual([]));
  it("allows only exact configured IPs, including IPv6", () => {
    expect(validateEnvironment({ ...base, TRUSTED_PROXY_IPS: "172.30.70.2, ::1" }).TRUSTED_PROXY_IPS).toEqual(["172.30.70.2", "::1"]);
  });
  it.each(["*", "true", "172.30.70.0/24", "caddy", "1"])("rejects broad or ambiguous proxy configuration %s", TRUSTED_PROXY_IPS => {
    expect(() => validateEnvironment({ ...base, TRUSTED_PROXY_IPS })).toThrow("exact proxy IP");
  });
});
