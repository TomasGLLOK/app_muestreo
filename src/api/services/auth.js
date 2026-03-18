import {
  get,
  getWithoutAuth,
  logoutRemote,
  postWithoutAuth
} from "@/api/services/http-client";

export async function login(email, password) {
  const result = await postWithoutAuth("/api/auth/login", { email, password });
  return result.user;
}

export async function register(email, fullName, organizationId, country, password) {
  const result = await postWithoutAuth("/api/auth/register", {
    email,
    full_name: fullName,
    organization_id: organizationId,
    country,
    password
  });
  return result.user;
}

export function listPublicOrganizations() {
  return getWithoutAuth("/api/public/organizations");
}

export function listPublicCountries() {
  return getWithoutAuth("/api/public/countries");
}

export function listPublicRegions(country) {
  return getWithoutAuth("/api/public/regions", { country: country || "" });
}

export async function me() {
  return get("/api/auth/me");
}

export async function logout() {
  await logoutRemote();
}
