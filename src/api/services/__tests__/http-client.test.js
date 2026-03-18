import { beforeEach, describe, expect, it, vi } from "vitest";

function mockJsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(data)
  };
}

describe("http-client security", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.cookie = "agro_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("rejects protected requests when there is no authenticated session", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse(401, { detail: "Authorization required" }))
      .mockResolvedValueOnce(mockJsonResponse(401, { detail: "Invalid refresh token" }));
    vi.stubGlobal("fetch", fetchMock);

    const { get } = await import("../http-client.js");

    await expect(get("/api/auth/me")).rejects.toThrow("Invalid refresh token");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
    expect(fetchMock.mock.calls[0][1].headers["X-Auth-Mode"]).toBe("cookie");
  });

  it("sends csrf header for mutating requests when csrf cookie exists", async () => {
    document.cookie = "agro_csrf=test-csrf-token; path=/";
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(200, { ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const { post } = await import("../http-client.js");

    await expect(post("/api/protected-action", { ok: true })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
    expect(fetchMock.mock.calls[0][1].headers["X-Auth-Mode"]).toBe("cookie");
    expect(fetchMock.mock.calls[0][1].headers["X-CSRF-Token"]).toBe("test-csrf-token");
  });

  it("sends required web auth headers and omits csrf on get requests", async () => {
    document.cookie = "agro_csrf=test-csrf-token; path=/";
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(200, { countries: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const { getWithoutAuth } = await import("../http-client.js");

    await expect(getWithoutAuth("/api/public/countries")).resolves.toEqual({ countries: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
    expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBe("application/json");
    expect(fetchMock.mock.calls[0][1].headers["X-Auth-Mode"]).toBe("cookie");
    expect(fetchMock.mock.calls[0][1].headers["X-CSRF-Token"]).toBeUndefined();
  });
});
