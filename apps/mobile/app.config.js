const APP_VARIANT = process.env.APP_VARIANT || "development";

const variantConfig = {
  development: {
    nameSuffix: " (Dev)",
    idSuffix: ".dev",
  },
  preview: {
    nameSuffix: " (Preview)",
    idSuffix: ".preview",
  },
  production: {
    nameSuffix: "",
    idSuffix: "",
  },
};

const currentVariant = variantConfig[APP_VARIANT] || variantConfig.development;
const appName = `Sampler${currentVariant.nameSuffix}`;
const bundleId = `com.agrosampling.mobile${currentVariant.idSuffix}`;

module.exports = {
  expo: {
    name: appName,
    slug: "agrosampling-mobile",
    version: "0.1.0",
    orientation: "portrait",
    userInterfaceStyle: "light",
    scheme: "agrosampling",
    runtimeVersion: {
      policy: "appVersion",
    },
    jsEngine: "hermes",
    updates: {
      fallbackToCacheTimeout: 0,
    },
    plugins: ["expo-document-picker", "expo-secure-store", "expo-notifications"],
    ios: {
      supportsTablet: false,
      bundleIdentifier: bundleId,
      buildNumber: "1",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: bundleId,
      versionCode: 1,
      adaptiveIcon: {
        backgroundColor: "#ffffff",
      },
    },
    web: {
      bundler: "metro",
    },
    extra: {
      appVariant: APP_VARIANT,
      apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000",
      eas: {
        projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "",
      },
    },
  },
};
