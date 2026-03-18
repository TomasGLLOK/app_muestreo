import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { Check, Loader2, LogIn, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/AuthContext";
import { listPublicCountries, listPublicOrganizations } from "@/api/services/auth";
import { createPageUrl } from "@/utils";

const loginTexts = {
  es: {
    login: "Iniciar sesión",
    register: "Crear cuenta",
    loginDesc: "Ingresa para acceder al portal de muestreos",
    registerDesc: "Registra un usuario para acceder al portal",
    fullName: "Nombre completo",
    organization: "Organización",
    country: "País",
    email: "Email",
    password: "Contraseña",
    confirmPassword: "Confirmar contraseña",
    enter: "Entrar",
    createAccount: "Crear cuenta",
    haveAccount: "Ya tengo cuenta",
    noAccount: "No tengo cuenta",
    invalidOrg: "Selecciona una organización válida",
    invalidCountry: "Selecciona un país válido",
    passwordMismatch: "Las contraseñas no coinciden",
    authError: "No fue posible autenticarte",
    reqTitle: "Requisitos de contraseña",
    reqMin: "Mínimo 8 caracteres",
    reqUpper: "Mínimo una mayúscula",
    reqLower: "Mínimo una minúscula",
    reqNumber: "Mínimo un número",
    reqSpecial: "Mínimo un caracter especial",
    reqMatch: "Las contraseñas coinciden",
    language: "Idioma"
  },
  en: {
    login: "Sign in",
    register: "Create account",
    loginDesc: "Sign in to access the sampling portal",
    registerDesc: "Register a user to access the portal",
    fullName: "Full name",
    organization: "Organization",
    country: "Country",
    email: "Email",
    password: "Password",
    confirmPassword: "Confirm password",
    enter: "Sign in",
    createAccount: "Create account",
    haveAccount: "I already have an account",
    noAccount: "I don't have an account",
    invalidOrg: "Select a valid organization",
    invalidCountry: "Select a valid country",
    passwordMismatch: "Passwords do not match",
    authError: "Authentication failed",
    reqTitle: "Password requirements",
    reqMin: "At least 8 characters",
    reqUpper: "At least one uppercase letter",
    reqLower: "At least one lowercase letter",
    reqNumber: "At least one number",
    reqSpecial: "At least one special character",
    reqMatch: "Passwords match",
    language: "Language"
  }
};

function SearchableListInput({
  label,
  value,
  onChange,
  onSelect,
  options,
  placeholder,
  required
}) {
  const [open, setOpen] = useState(false);
  const filtered = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (!query) return [];
    return options.filter((option) => option.label.toLowerCase().includes(query)).slice(0, 8);
  }, [options, value]);

  return (
    <div className="relative">
      <Label>{label}</Label>
      <Input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setTimeout(() => setOpen(false), 120);
        }}
        placeholder={placeholder}
        required={required}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-20 mt-1 w-full rounded-md border bg-white shadow-sm max-h-44 overflow-y-auto">
          {filtered.map((option) => (
            <button
              type="button"
              key={option.id}
              className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50"
              onMouseDown={() => {
                onSelect(option);
                setOpen(false);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Login() {
  const { login, register, isAuthenticated } = useAuth();
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [organizations, setOrganizations] = useState([]);
  const [countries, setCountries] = useState([]);
  const [language, setLanguage] = useState(() => localStorage.getItem("app-language") || "es");
  const [formData, setFormData] = useState({
    fullName: "",
    organizationId: "",
    organizationName: "",
    country: "",
    email: "",
    password: "",
    confirmPassword: ""
  });

  const t = loginTexts[language] || loginTexts.es;

  useEffect(() => {
    localStorage.setItem("app-language", language);
  }, [language]);

  useEffect(() => {
    Promise.all([listPublicOrganizations(), listPublicCountries()])
      .then(([orgs, countryList]) => {
        setOrganizations(orgs.map((item) => ({ id: item.id, label: item.name })));
        setCountries(countryList.map((item) => ({ id: item, label: item })));
      })
      .catch(() => {
        setError("No fue posible cargar las opciones de registro");
      });
  }, []);

  const checks = useMemo(() => {
    const password = formData.password || "";
    const matches = formData.confirmPassword.length > 0 && formData.password === formData.confirmPassword;
    return [
      { key: "min", label: t.reqMin, ok: password.length >= 8 },
      { key: "upper", label: t.reqUpper, ok: /[A-Z]/.test(password) },
      { key: "lower", label: t.reqLower, ok: /[a-z]/.test(password) },
      { key: "number", label: t.reqNumber, ok: /[0-9]/.test(password) },
      { key: "special", label: t.reqSpecial, ok: /[^A-Za-z0-9]/.test(password) },
      { key: "match", label: t.reqMatch, ok: matches }
    ];
  }, [formData.confirmPassword, formData.password, t.reqLower, t.reqMatch, t.reqMin, t.reqNumber, t.reqSpecial, t.reqUpper]);

  const passwordRulesValid = checks.filter((item) => item.key !== "match").every((item) => item.ok);

  if (isAuthenticated) {
    return <Navigate to={createPageUrl("Dashboard")} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isRegisterMode) {
        if (!formData.organizationId) throw new Error(t.invalidOrg);
        if (!countries.some((c) => c.id === formData.country)) throw new Error(t.invalidCountry);
        if (!passwordRulesValid) throw new Error(t.reqTitle);
        if (formData.password !== formData.confirmPassword) throw new Error(t.passwordMismatch);
        await register(
          formData.email,
          formData.fullName,
          formData.organizationId,
          formData.country,
          formData.password
        );
      } else {
        await login(formData.email, formData.password);
      }
    } catch (err) {
      setError(err.message || t.authError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between mb-2">
            <CardTitle className="flex items-center gap-2">
              <LogIn className="w-5 h-5 text-emerald-600" />
              {isRegisterMode ? t.register : t.login}
            </CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLanguage((prev) => (prev === "es" ? "en" : "es"))}
            >
              {t.language}: {language.toUpperCase()}
            </Button>
          </div>
          <CardDescription>{isRegisterMode ? t.registerDesc : t.loginDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            {isRegisterMode && (
              <div>
                <Label>{t.fullName}</Label>
                <Input
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  required
                />
              </div>
            )}

            {isRegisterMode && (
              <SearchableListInput
                label={t.organization}
                value={formData.organizationName}
                onChange={(value) => setFormData({ ...formData, organizationName: value, organizationId: "" })}
                onSelect={(option) =>
                  setFormData({ ...formData, organizationName: option.label, organizationId: option.id })
                }
                options={organizations}
                placeholder={t.organization}
                required
              />
            )}

            {isRegisterMode && (
              <SearchableListInput
                label={t.country}
                value={formData.country}
                onChange={(value) => setFormData({ ...formData, country: value })}
                onSelect={(option) => setFormData({ ...formData, country: option.id })}
                options={countries}
                placeholder={t.country}
                required
              />
            )}

            <div>
              <Label>{t.email}</Label>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
              />
            </div>

            <div>
              <Label>{t.password}</Label>
              <Input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                required
                minLength={8}
              />
            </div>

            {isRegisterMode && (
              <div>
                <Label>{t.confirmPassword}</Label>
                <Input
                  type="password"
                  value={formData.confirmPassword}
                  onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                  required
                  minLength={8}
                />
              </div>
            )}

            {isRegisterMode && (
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-medium">{t.reqTitle}</p>
                {checks.map((item) => (
                  <p key={item.key} className="flex items-center gap-1">
                    {item.ok ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3 text-red-500" />}
                    {item.label}
                  </p>
                ))}
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}

            <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={loading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : isRegisterMode ? t.createAccount : t.enter}
            </Button>
          </form>

          <Button
            variant="ghost"
            className="w-full mt-3"
            onClick={() => setIsRegisterMode(!isRegisterMode)}
          >
            {isRegisterMode ? t.haveAccount : t.noAccount}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
