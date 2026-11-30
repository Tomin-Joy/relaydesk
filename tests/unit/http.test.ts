import { describe, expect, it } from "vitest";
import { boolQuery, checkOrigin, HttpError, intQuery, isLocalhostRequest, isSecureRequest, requestBaseUrl } from "@/lib/http";

const req = (url: string, headers: Record<string, string> = {}, method = "POST") => new Request(url, { method, headers });

describe("origin check (CSRF)", () => {
  it("accepts same-host origins and requests without an Origin header", () => {
    expect(() => checkOrigin(req("https://relay.example/api/x", { origin: "https://relay.example", host: "relay.example" }))).not.toThrow();
    expect(() => checkOrigin(req("https://relay.example/api/x", { host: "relay.example" }))).not.toThrow();
  });

  it("rejects cross-site origins", () => {
    expect(() => checkOrigin(req("https://relay.example/api/x", { origin: "https://evil.example", host: "relay.example" }))).toThrow(HttpError);
    expect(() => checkOrigin(req("https://relay.example/api/x", { origin: "garbage", host: "relay.example" }))).toThrow(HttpError);
  });

  it("uses the forwarded host behind a proxy", () => {
    const r = req("http://10.0.0.5:3000/api/x", { origin: "https://relay.example", "x-forwarded-host": "relay.example" });
    expect(() => checkOrigin(r)).not.toThrow();
  });
});

describe("request helpers", () => {
  it("detects https via the url or the proxy header", () => {
    expect(isSecureRequest(req("https://a.example/"))).toBe(true);
    expect(isSecureRequest(req("http://a.example/"))).toBe(false);
    expect(isSecureRequest(req("http://a.example/", { "x-forwarded-proto": "https" }))).toBe(true);
  });

  it("derives the base url", () => {
    expect(requestBaseUrl(req("http://127.0.0.1:3000/x", { host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(requestBaseUrl(req("http://x/x", { host: "relay.example", "x-forwarded-proto": "https" }))).toBe("https://relay.example");
  });

  it("knows localhost", () => {
    expect(isLocalhostRequest(req("http://localhost:3000/", { host: "localhost:3000" }))).toBe(true);
    expect(isLocalhostRequest(req("http://x/", { host: "127.0.0.1:3000" }))).toBe(true);
    expect(isLocalhostRequest(req("http://x/", { host: "relay.example" }))).toBe(false);
  });

  it("parses bounded ints and booleans from the query string", () => {
    const url = new URL("http://x/?a=5&b=abc&c=999&t=1&f=false&e=");
    expect(intQuery(url, "a", 1, 0, 10)).toBe(5);
    expect(intQuery(url, "b", 1, 0, 10)).toBe(1);
    expect(intQuery(url, "c", 1, 0, 10)).toBe(10);
    expect(intQuery(url, "missing", 7, 0, 10)).toBe(7);
    expect(boolQuery(url, "t")).toBe(true);
    expect(boolQuery(url, "f", true)).toBe(false);
    expect(boolQuery(url, "e")).toBe(true);
    expect(boolQuery(url, "missing")).toBe(false);
  });
});
