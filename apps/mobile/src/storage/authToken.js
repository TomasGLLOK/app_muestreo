import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const SERVICE = "agrosampling_mobile_auth";
const ACCESS_TOKEN_KEY = "access_token";
const REFRESH_TOKEN_KEY = "refresh_token";

function canUseSecureStore() {
  return typeof SecureStore.isAvailableAsync === "function";
}

async function getSecureItem(key) {
  if (canUseSecureStore() && (await SecureStore.isAvailableAsync())) {
    return SecureStore.getItemAsync(key, { keychainService: SERVICE });
  }
  return AsyncStorage.getItem(key);
}

async function setSecureItem(key, value) {
  if (canUseSecureStore() && (await SecureStore.isAvailableAsync())) {
    await SecureStore.setItemAsync(key, value, { keychainService: SERVICE });
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function deleteSecureItem(key) {
  if (canUseSecureStore() && (await SecureStore.isAvailableAsync())) {
    await SecureStore.deleteItemAsync(key, { keychainService: SERVICE });
    return;
  }
  await AsyncStorage.removeItem(key);
}

export async function getAuthTokens() {
  const [accessToken, refreshToken] = await Promise.all([
    getSecureItem(ACCESS_TOKEN_KEY),
    getSecureItem(REFRESH_TOKEN_KEY)
  ]);
  return {
    accessToken: accessToken || "",
    refreshToken: refreshToken || ""
  };
}

export async function setAuthTokens({ accessToken = "", refreshToken = "" } = {}) {
  await Promise.all([
    accessToken ? setSecureItem(ACCESS_TOKEN_KEY, accessToken) : deleteSecureItem(ACCESS_TOKEN_KEY),
    refreshToken ? setSecureItem(REFRESH_TOKEN_KEY, refreshToken) : deleteSecureItem(REFRESH_TOKEN_KEY)
  ]);
}

export async function clearAuthTokens() {
  await Promise.all([deleteSecureItem(ACCESS_TOKEN_KEY), deleteSecureItem(REFRESH_TOKEN_KEY)]);
}

export async function getAuthToken() {
  const { accessToken } = await getAuthTokens();
  return accessToken;
}

export async function setAuthToken(token) {
  const { refreshToken } = await getAuthTokens();
  await setAuthTokens({ accessToken: token, refreshToken });
}

export async function clearAuthToken() {
  await clearAuthTokens();
}

export async function getRefreshToken() {
  const { refreshToken } = await getAuthTokens();
  return refreshToken;
}
