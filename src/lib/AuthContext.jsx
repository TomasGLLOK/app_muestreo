import React, { createContext, useState, useContext, useEffect } from "react";
import {
  login as loginApi,
  logout as logoutApi,
  me as meApi,
  register as registerApi
} from "@/api/services/auth";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings] = useState(null);

  useEffect(() => {
    checkAppState();
  }, []);

  const checkApiAuth = async () => {
    setAuthError(null);
    setIsLoadingAuth(true);
    try {
      const currentUser = await meApi();
      setUser(currentUser);
      setIsAuthenticated(true);
    } catch {
      setUser(null);
      setIsAuthenticated(false);
      setAuthError({ type: "auth_required", message: "Authentication required" });
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const checkAppState = async () => {
    await checkApiAuth();
  };

  const logout = async (shouldRedirect = true) => {
    setUser(null);
    setIsAuthenticated(false);
    await logoutApi();
    if (shouldRedirect) {
      window.location.href = "/Login";
    }
  };

  const navigateToLogin = () => {
    if (window.location.pathname !== "/Login") {
      window.location.href = "/Login";
    }
  };

  const login = async (email, password) => {
    const loggedInUser = await loginApi(email, password);
    setUser(loggedInUser);
    setIsAuthenticated(true);
    setAuthError(null);
    return loggedInUser;
  };

  const register = async (email, fullName, organizationId, country, password) => {
    const registeredUser = await registerApi(email, fullName, organizationId, country, password);
    setUser(registeredUser);
    setIsAuthenticated(true);
    setAuthError(null);
    return registeredUser;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoadingAuth,
        isLoadingPublicSettings,
        authError,
        appPublicSettings,
        logout,
        navigateToLogin,
        checkAppState,
        login,
        register
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
