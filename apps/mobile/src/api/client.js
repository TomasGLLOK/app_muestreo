import { clearAuthTokens, getAuthTokens, setAuthTokens } from "../storage/authToken";

const envBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const fallbackBaseUrl = "http://127.0.0.1:8000";
export const API_BASE_URL = (envBaseUrl || fallbackBaseUrl).replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 15000;
let refreshInFlight = null;

function assertSafeBaseUrl() {
  if (__DEV__) return;
  if (!API_BASE_URL.startsWith("https://")) {
    throw new Error("Production API must use HTTPS");
  }
}

async function requestOnce(path, { method = "GET", token, body } = {}) {
  assertSafeBaseUrl();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Request timeout");
    }
    throw new Error("Network error");
  } finally {
    clearTimeout(timeout);
  }

  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function requestErrorMessage(response, data) {
  return data?.detail || `Request failed with ${response.status}`;
}

async function refreshAccessToken() {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const { refreshToken } = await getAuthTokens();
        if (!refreshToken) {
          throw new Error("Authentication required");
        }
        const { response, data } = await requestOnce("/api/auth/refresh", {
          method: "POST",
          body: { refresh_token: refreshToken }
        });
        if (!response.ok) {
          await clearAuthTokens();
          throw new Error(requestErrorMessage(response, data));
        }
        const accessToken = String(data?.access_token || "");
        const nextRefreshToken = String(data?.refresh_token || "");
        if (!accessToken || !nextRefreshToken) {
          await clearAuthTokens();
          throw new Error("Invalid token refresh response");
        }
        await setAuthTokens({ accessToken, refreshToken: nextRefreshToken });
        return { accessToken, refreshToken: nextRefreshToken };
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

async function request(path, { method = "GET", token, body, allowRefresh = true } = {}) {
  let effectiveToken = token;
  if (token) {
    const storedTokens = await getAuthTokens();
    if (storedTokens.accessToken) {
      effectiveToken = storedTokens.accessToken;
    }
  }

  const firstAttempt = await requestOnce(path, {
    method,
    token: effectiveToken,
    body
  });
  if (firstAttempt.response.status === 401 && effectiveToken && allowRefresh) {
    const refreshed = await refreshAccessToken();
    const retryAttempt = await requestOnce(path, {
      method,
      token: refreshed.accessToken,
      body
    });
    if (!retryAttempt.response.ok) {
      throw new Error(requestErrorMessage(retryAttempt.response, retryAttempt.data));
    }
    return retryAttempt.data;
  }

  const { response, data } = firstAttempt;
  if (!response.ok) {
    throw new Error(requestErrorMessage(response, data));
  }
  return data;
}

export function login(email, password) {
  return request("/api/auth/login", {
    method: "POST",
    allowRefresh: false,
    body: { email, password }
  });
}

export function registerSampler(payload) {
  return request("/api/auth/register-sampler", {
    method: "POST",
    allowRefresh: false,
    body: payload
  });
}

export function listPublicOrganizations() {
  return request("/api/public/organizations");
}

export function listPublicCountries() {
  return request("/api/public/countries");
}

export function listPublicRegions(country) {
  return request(`/api/public/regions?country=${encodeURIComponent(country || "")}`);
}

export function me(token) {
  return request("/api/auth/me", { token });
}

export async function refreshSession(refreshToken) {
  const result = await request("/api/auth/refresh", {
    method: "POST",
    allowRefresh: false,
    body: { refresh_token: refreshToken }
  });
  await setAuthTokens({
    accessToken: String(result?.access_token || ""),
    refreshToken: String(result?.refresh_token || "")
  });
  return result;
}

export function logout(token, refreshToken) {
  return request("/api/auth/logout", {
    method: "POST",
    token,
    allowRefresh: false,
    body: { refresh_token: refreshToken || "" }
  });
}

export function listSamplingRequests(token) {
  return request("/api/sampling-requests?sort=-scheduled_date", { token });
}

export function decideSamplingRequest(token, requestId, decision, comment = "") {
  return request(`/api/sampling-requests/${encodeURIComponent(requestId)}/sampler-decision`, {
    method: "POST",
    token,
    body: { decision, comment }
  });
}

export function startSamplingRequest(token, requestId) {
  return request(`/api/sampling-requests/${encodeURIComponent(requestId)}/sampler-start`, {
    method: "POST",
    token
  });
}

export function completeSamplingRequest(token, requestId, payload) {
  return request(`/api/sampling-requests/${encodeURIComponent(requestId)}/sampler-complete`, {
    method: "POST",
    token,
    body: payload
  });
}

export function listNotifications(token, unreadOnly = false) {
  return request(`/api/notifications?unread_only=${unreadOnly ? "true" : "false"}`, { token });
}

export function markNotificationRead(token, notificationId) {
  return request(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "POST",
    token
  });
}

export function registerPushToken(token, pushToken, platform = "unknown") {
  return request("/api/push-tokens", {
    method: "POST",
    token,
    body: { token: pushToken, platform }
  });
}

export function getMySamplerProfile(token) {
  return request("/api/samplers/me-profile", { token });
}

export function updateMySamplerProfile(token, payload) {
  return request("/api/samplers/me-profile", {
    method: "PUT",
    token,
    body: payload
  });
}

export function uploadMySamplerCertificate(token, payload) {
  return request("/api/samplers/me-profile/certificates", {
    method: "POST",
    token,
    body: payload
  });
}

export function deleteMySamplerCertificate(token, certificateId) {
  return request(`/api/samplers/me-profile/certificates/${encodeURIComponent(certificateId)}`, {
    method: "DELETE",
    token
  });
}
