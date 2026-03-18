const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const AUTH_MODE_HEADER = "X-Auth-Mode";
const AUTH_MODE_COOKIE = "cookie";
const CSRF_HEADER = "X-CSRF-Token";
const CSRF_COOKIE = "agro_csrf";
let refreshInFlight = null;

export const getApiBaseUrl = () => apiBaseUrl;

export function getAccessToken() {
  return null;
}

export function getRefreshToken() {
  return null;
}

export function setAuthTokens(accessToken, refreshToken) {
  void accessToken;
  void refreshToken;
}

export function setAccessToken(token) {
  void token;
}

export function clearAuthTokens() {
  return undefined;
}

export function clearAccessToken() {
  return undefined;
}

function buildUrl(path, query) {
  const url = new URL(`${apiBaseUrl}${path}`);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });
  }
  return url;
}

function getCookie(name) {
  if (typeof document === "undefined") return "";
  const cookies = document.cookie ? document.cookie.split(";") : [];
  for (const entry of cookies) {
    const [rawKey, ...rawValue] = entry.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rawValue.join("="));
    }
  }
  return "";
}

async function extractErrorMessage(response, fallback) {
  const data = await response.json().catch(() => ({}));
  return data.detail || `${fallback} failed with ${response.status}`;
}

function buildHeaders(method, extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json",
    [AUTH_MODE_HEADER]: AUTH_MODE_COOKIE,
    ...extraHeaders
  };
  if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) {
    const csrfToken = getCookie(CSRF_COOKIE);
    if (csrfToken) {
      headers[CSRF_HEADER] = csrfToken;
    }
  }
  return headers;
}

async function performRequest(path, { method = "GET", query, body, accessToken } = {}) {
  return fetch(buildUrl(path, query), {
    method,
    credentials: "include",
    headers: buildHeaders(method, accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

async function refreshAccessToken() {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch(`${apiBaseUrl}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: buildHeaders("POST"),
        body: JSON.stringify({})
      });
      if (!response.ok) {
        const message = await extractErrorMessage(response, "Session refresh");
        throw new Error(message);
      }
      await response.json().catch(() => ({}));
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function requestWithAutoRefresh(path, { method = "GET", query, body } = {}) {
  const firstResponse = await performRequest(path, { method, query, body });
  if (firstResponse.status === 401) {
    await refreshAccessToken();
    const retryResponse = await performRequest(path, { method, query, body });
    if (!retryResponse.ok) {
      throw new Error(await extractErrorMessage(retryResponse, `${method} ${path}`));
    }
    return retryResponse.json();
  }
  if (!firstResponse.ok) {
    throw new Error(await extractErrorMessage(firstResponse, `${method} ${path}`));
  }
  return firstResponse.json();
}

export async function get(path, query) {
  return requestWithAutoRefresh(path, { method: "GET", query });
}

export async function post(path, body) {
  return requestWithAutoRefresh(path, { method: "POST", body });
}

export async function del(path) {
  return requestWithAutoRefresh(path, { method: "DELETE" });
}

export async function logoutRemote() {
  try {
    await fetch(`${apiBaseUrl}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: buildHeaders("POST"),
      body: JSON.stringify({})
    });
  } catch {
    // Local logout still applies when remote logout fails.
  }
}

export async function refreshSession() {
  await refreshAccessToken();
}

export function hasRefreshToken() {
  return false;
}

export function setRefreshToken(token) {
  void token;
}

export async function postWithoutAuth(path, body) {
  const response = await fetch(buildUrl(path), {
    method: "POST",
    credentials: "include",
    headers: buildHeaders("POST"),
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, `POST ${path}`));
  }
  return response.json();
}

export async function getWithoutAuth(path, query) {
  const response = await fetch(buildUrl(path, query), {
    method: "GET",
    credentials: "include",
    headers: buildHeaders("GET")
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, `GET ${path}`));
  }
  return response.json();
}
