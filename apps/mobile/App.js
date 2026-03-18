import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Notifications from "expo-notifications";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import {
  API_BASE_URL,
  completeSamplingRequest,
  decideSamplingRequest,
  deleteMySamplerCertificate,
  getMySamplerProfile,
  listNotifications,
  listPublicCountries,
  listPublicRegions,
  listSamplingRequests,
  login,
  logout,
  markNotificationRead,
  me,
  refreshSession,
  registerPushToken,
  registerSampler,
  startSamplingRequest,
  updateMySamplerProfile,
  uploadMySamplerCertificate
} from "./src/api/client";
import { clearAuthTokens, getAuthTokens, setAuthTokens } from "./src/storage/authToken";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function getExpoPushTokenSafe() {
  try {
    const permissions = await Notifications.getPermissionsAsync();
    let finalStatus = permissions.status;
    if (finalStatus !== "granted") {
      const asked = await Notifications.requestPermissionsAsync();
      finalStatus = asked.status;
    }
    if (finalStatus !== "granted") {
      return "";
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ||
      Constants?.easConfig?.projectId ||
      undefined;
    const tokenResponse = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();
    return tokenResponse?.data || "";
  } catch {
    return "";
  }
}

const executionOptions = {
  fieldCondition: ["Seco", "Húmedo", "Encharcado"],
  yesNo: ["Si", "No"],
  phenologicalStage: ["Brotación", "Cuaja", "Desarrollo fruto", "Maduración", "Postcosecha campo"],
  recentWeather: ["Lluvia", "Viento", "Helada", "Normal"],
  irrigation: ["En proceso", "Reciente", "No observado"],
  driftRisk: ["En curso", "Últimas 24 horas", "No observado"],
  visibleResidues: ["Ausentes", "Presentes"],
  containerType: ["Sin contenedor", "Cooler", "Refrigerado", "Otro"],
  sampleDelivery: ["Currier", "Laboratorio", "Exportadora", "Otro"],
};

function getInitialExecutionForm() {
  return {
    field_condition: "",
    has_erosion: "",
    phenological_stage: "",
    recent_weather: "",
    irrigation: "",
    drift_risk: "",
    visible_residues: "",
    perimeter_closure: "",
    sample_count: "",
    sample_quantity: "",
    temperature_c: "",
    container_type: "",
    container_type_other: "",
    sample_delivery: "",
    sample_delivery_other: "",
  };
}

function OptionSelector({ label, value, options, onChange }) {
  return (
    <View style={styles.executionField}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.optionChipContainer}>
        {options.map((option) => {
          const selected = value === option;
          return (
            <Pressable
              key={option}
              onPress={() => onChange(option)}
              style={[styles.optionChip, selected && styles.optionChipSelected]}
            >
              <Text style={[styles.optionChipText, selected && styles.optionChipTextSelected]}>{option}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ExecutionStartModal({
  visible,
  item,
  form,
  onChange,
  onClose,
  onSubmit,
  saving = false,
  error = "",
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <KeyboardAvoidingView
          style={styles.modalContainer}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Formato de ejecución</Text>
              <Pressable style={styles.linkButton} onPress={onClose} disabled={saving}>
                <Text style={styles.linkButtonText}>Cerrar</Text>
              </Pressable>
            </View>
            <Text style={styles.helper}>Solicitud: {item?.request_number || item?.id || "-"}</Text>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
            >
              <OptionSelector
                label="Estado de terreno"
                value={form.field_condition}
                options={executionOptions.fieldCondition}
                onChange={(value) => onChange("field_condition", value)}
              />
              <OptionSelector
                label="¿Existe erosión?"
                value={form.has_erosion}
                options={executionOptions.yesNo}
                onChange={(value) => onChange("has_erosion", value)}
              />
              <OptionSelector
                label="Etapa fenológica"
                value={form.phenological_stage}
                options={executionOptions.phenologicalStage}
                onChange={(value) => onChange("phenological_stage", value)}
              />
              <OptionSelector
                label="Clima reciente"
                value={form.recent_weather}
                options={executionOptions.recentWeather}
                onChange={(value) => onChange("recent_weather", value)}
              />
              <OptionSelector
                label="Riego"
                value={form.irrigation}
                options={executionOptions.irrigation}
                onChange={(value) => onChange("irrigation", value)}
              />
              <OptionSelector
                label="Riesgo deriva aplicaciones vecinas"
                value={form.drift_risk}
                options={executionOptions.driftRisk}
                onChange={(value) => onChange("drift_risk", value)}
              />
              <OptionSelector
                label="Residuos/envases visibles"
                value={form.visible_residues}
                options={executionOptions.visibleResidues}
                onChange={(value) => onChange("visible_residues", value)}
              />
              <OptionSelector
                label="Cierre perimetral"
                value={form.perimeter_closure}
                options={executionOptions.yesNo}
                onChange={(value) => onChange("perimeter_closure", value)}
              />

              <View style={styles.executionField}>
                <Text style={styles.label}>N° de muestras</Text>
                <TextInput
                  style={styles.input}
                  value={form.sample_count}
                  onChangeText={(value) => onChange("sample_count", value)}
                  keyboardType="numeric"
                  placeholder="0"
                />
              </View>
              <View style={styles.executionField}>
                <Text style={styles.label}>Litros o Kg de la muestra</Text>
                <TextInput
                  style={styles.input}
                  value={form.sample_quantity}
                  onChangeText={(value) => onChange("sample_quantity", value)}
                  keyboardType="decimal-pad"
                  placeholder="0.0"
                />
              </View>
              <View style={styles.executionField}>
                <Text style={styles.label}>Temperatura (°C)</Text>
                <TextInput
                  style={styles.input}
                  value={form.temperature_c}
                  onChangeText={(value) => onChange("temperature_c", value)}
                  keyboardType="decimal-pad"
                  placeholder="0.0"
                />
              </View>

              <OptionSelector
                label="Tipo de contenedor"
                value={form.container_type}
                options={executionOptions.containerType}
                onChange={(value) => {
                  onChange("container_type", value);
                  if (value !== "Otro") onChange("container_type_other", "");
                }}
              />
              {form.container_type === "Otro" ? (
                <View style={styles.executionField}>
                  <Text style={styles.label}>Detalle de contenedor</Text>
                  <TextInput
                    style={styles.input}
                    value={form.container_type_other}
                    onChangeText={(value) => onChange("container_type_other", value)}
                    placeholder="Especifica el contenedor"
                  />
                </View>
              ) : null}

              <OptionSelector
                label="Entrega de muestra"
                value={form.sample_delivery}
                options={executionOptions.sampleDelivery}
                onChange={(value) => {
                  onChange("sample_delivery", value);
                  if (value !== "Otro") onChange("sample_delivery_other", "");
                }}
              />
              {form.sample_delivery === "Otro" ? (
                <View style={styles.executionField}>
                  <Text style={styles.label}>Detalle de entrega</Text>
                  <TextInput
                    style={styles.input}
                    value={form.sample_delivery_other}
                    onChangeText={(value) => onChange("sample_delivery_other", value)}
                    placeholder="Especifica el tipo de entrega"
                  />
                </View>
              ) : null}

              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.button, styles.modalSubmitButton, saving && styles.buttonDisabled]}
                onPress={onSubmit}
                disabled={saving}
              >
                <Text style={styles.buttonText}>{saving ? "Enviando..." : "Enviar"}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function LoginView({ onLogin, onRegister, loading, error }) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [countries, setCountries] = useState([]);
  const [regions, setRegions] = useState([]);
  const [showCountrySuggestions, setShowCountrySuggestions] = useState(false);
  const [showRegionSuggestions, setShowRegionSuggestions] = useState(false);
  const [registerData, setRegisterData] = useState({
    rut_dni: "",
    first_names: "",
    last_names: "",
    phone: "",
    country: "",
    region_query: "",
    selected_regions: [],
  });

  useEffect(() => {
    if (!isRegister) return;
    listPublicCountries()
      .then((cts) => {
        setCountries(Array.isArray(cts) ? cts : []);
      })
      .catch(() => {});
  }, [isRegister]);

  useEffect(() => {
    if (!isRegister || !registerData.country) {
      setRegions([]);
      return;
    }
    listPublicRegions(registerData.country)
      .then((items) => setRegions(Array.isArray(items) ? items : []))
      .catch(() => setRegions([]));
  }, [isRegister, registerData.country]);

  const passwordChecks = useMemo(() => {
    const value = password || "";
    return [
      { label: "Minimo 8 caracteres", ok: value.length >= 8 },
      { label: "Minimo una mayuscula", ok: /[A-Z]/.test(value) },
      { label: "Minimo una minuscula", ok: /[a-z]/.test(value) },
      { label: "Minimo un numero", ok: /[0-9]/.test(value) },
      { label: "Minimo un caracter especial", ok: /[^A-Za-z0-9]/.test(value) },
      { label: "Contrasenas coinciden", ok: confirmPassword.length > 0 && value === confirmPassword },
    ];
  }, [password, confirmPassword]);

  const passwordPolicyValid = passwordChecks.slice(0, 5).every((item) => item.ok);
  const countrySelected = countries.includes(registerData.country);
  const countrySuggestionsVisible =
    showCountrySuggestions &&
    registerData.country.trim().length > 0 &&
    countries.length > 0 &&
    !countrySelected;
  const regionSuggestionsVisible =
    showRegionSuggestions &&
    registerData.region_query.trim().length > 0 &&
    regions.length > 0;
  const hasOpenSuggestions = countrySuggestionsVisible || regionSuggestionsVisible;

  const handleRegister = () => {
    const requiredFields = [
      registerData.rut_dni,
      registerData.first_names,
      registerData.last_names,
      email,
      registerData.phone,
      registerData.country,
      password,
      confirmPassword,
    ];
    if (requiredFields.some((value) => !String(value || "").trim()) || registerData.selected_regions.length === 0) {
      return onRegister(null, { localError: "Completa todos los campos obligatorios" });
    }
    if (!passwordPolicyValid || password !== confirmPassword) {
      return onRegister(null, { localError: "La contrasena no cumple los requisitos" });
    }
    return onRegister(
      {
        rut_dni: registerData.rut_dni,
        first_names: registerData.first_names,
        last_names: registerData.last_names,
        email: email.trim().toLowerCase(),
        phone: registerData.phone,
        country: registerData.country,
        regions: registerData.selected_regions,
        password,
      },
      null
    );
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Sampler</Text>
      <Text style={styles.subtitle}>
        {isRegister ? "Crear usuario muestreador" : "Acceso muestreadores"}
      </Text>

      {isRegister ? (
        <ScrollView
          contentContainerStyle={styles.registerScrollContent}
          keyboardShouldPersistTaps="always"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          nestedScrollEnabled
          onScrollBeginDrag={() => {
            setShowCountrySuggestions(false);
            setShowRegionSuggestions(false);
          }}
        >
          {hasOpenSuggestions ? (
            <Pressable
              style={styles.dropdownBackdrop}
              onPress={() => {
                Keyboard.dismiss();
                setShowCountrySuggestions(false);
                setShowRegionSuggestions(false);
              }}
            />
          ) : null}
          <Text style={styles.label}>RUT / DNI</Text>
          <TextInput style={styles.input} value={registerData.rut_dni} onChangeText={(value) => setRegisterData((prev) => ({ ...prev, rut_dni: value }))} />
          <Text style={styles.label}>Nombre(s)</Text>
          <TextInput style={styles.input} value={registerData.first_names} onChangeText={(value) => setRegisterData((prev) => ({ ...prev, first_names: value }))} />
          <Text style={styles.label}>Apellidos</Text>
          <TextInput style={styles.input} value={registerData.last_names} onChangeText={(value) => setRegisterData((prev) => ({ ...prev, last_names: value }))} />
          <Text style={styles.label}>Email</Text>
          <TextInput autoCapitalize="none" keyboardType="email-address" style={styles.input} value={email} onChangeText={setEmail} />
          <Text style={styles.label}>Telefono</Text>
          <TextInput style={styles.input} value={registerData.phone} onChangeText={(value) => setRegisterData((prev) => ({ ...prev, phone: value }))} />

          <Text style={styles.label}>Pais</Text>
          <TextInput
            style={styles.input}
            value={registerData.country}
            onChangeText={(value) => {
              setRegisterData((prev) => ({ ...prev, country: value, region_query: "", selected_regions: [] }));
              setShowCountrySuggestions(true);
              setShowRegionSuggestions(false);
            }}
            onFocus={() => setShowCountrySuggestions(true)}
            placeholder="Escribe para buscar"
          />
          {countrySuggestionsVisible ? (
            <View style={styles.suggestionsBox}>
              {countries
                .filter((country) =>
                  country.toLowerCase().includes(registerData.country.trim().toLowerCase())
                )
                .slice(0, 8)
                .map((country) => (
                  <Pressable
                    key={country}
                    onPressIn={() => {
                      setRegisterData((prev) => ({ ...prev, country, region_query: "", selected_regions: [] }));
                      setShowCountrySuggestions(false);
                      setShowRegionSuggestions(false);
                    }}
                    style={styles.suggestionItem}
                  >
                    <Text>{country}</Text>
                  </Pressable>
                ))}
            </View>
          ) : null}

          <Text style={styles.label}>Estado / Region</Text>
          <TextInput
            style={styles.input}
            value={registerData.region_query}
            onChangeText={(value) => {
              setRegisterData((prev) => ({ ...prev, region_query: value }));
              setShowRegionSuggestions(true);
            }}
            onFocus={() => setShowRegionSuggestions(true)}
            placeholder="Escribe para agregar regiones"
          />
          {regionSuggestionsVisible ? (
            <View style={styles.suggestionsBox}>
              {regions
                .filter((region) =>
                  region.toLowerCase().includes(registerData.region_query.trim().toLowerCase())
                )
                .filter((region) => !registerData.selected_regions.includes(region))
                .slice(0, 8)
                .map((region) => (
                  <Pressable
                    key={region}
                    onPressIn={() => {
                      setRegisterData((prev) => ({
                        ...prev,
                        selected_regions: [...prev.selected_regions, region],
                        region_query: "",
                      }));
                      setShowRegionSuggestions(false);
                    }}
                    style={styles.suggestionItem}
                  >
                    <Text>{region}</Text>
                  </Pressable>
                ))}
            </View>
          ) : null}
          {registerData.selected_regions.length > 0 ? (
            <View style={styles.selectedList}>
              {registerData.selected_regions.map((region) => (
                <View key={region} style={styles.selectedListItem}>
                  <Text style={styles.selectedListText}>{region}</Text>
                  <Pressable
                    hitSlop={10}
                    onPress={() =>
                      setRegisterData((prev) => ({
                        ...prev,
                        selected_regions: prev.selected_regions.filter((item) => item !== region),
                      }))
                    }
                  >
                    <Text style={styles.selectedListRemove}>X</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <Text style={styles.label}>Contrasena</Text>
          <TextInput secureTextEntry style={styles.input} value={password} onChangeText={setPassword} placeholder="********" />
          <Text style={styles.label}>Confirmar contrasena</Text>
          <TextInput secureTextEntry style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder="********" />

          <View style={{ marginTop: 6, marginBottom: 8 }}>
            {passwordChecks.map((item) => (
              <Text key={item.label} style={{ color: item.ok ? "#047857" : "#64748b", fontSize: 12, marginBottom: 2 }}>
                {item.ok ? "✓" : "•"} {item.label}
              </Text>
            ))}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable style={[styles.button, loading && styles.buttonDisabled]} disabled={loading} onPress={handleRegister}>
            <Text style={styles.buttonText}>{loading ? "Creando..." : "Crear cuenta"}</Text>
          </Pressable>

          <Pressable style={[styles.button, styles.buttonSecondary, styles.registerBackButton]} onPress={() => setIsRegister(false)}>
            <Text style={styles.buttonSecondaryText}>Ya tengo cuenta</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <>
          <Text style={styles.label}>Email</Text>
          <TextInput
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="usuario@dominio.com"
          />

          <Text style={styles.label}>Contrasena</Text>
          <TextInput
            secureTextEntry
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="********"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            style={[styles.button, loading && styles.buttonDisabled]}
            disabled={loading}
            onPress={() => onLogin(email, password)}
          >
            <Text style={styles.buttonText}>{loading ? "Ingresando..." : "Iniciar sesion"}</Text>
          </Pressable>

          <Pressable style={[styles.button, styles.buttonSecondary, { marginTop: 10 }]} onPress={() => setIsRegister(true)}>
            <Text style={styles.buttonSecondaryText}>Crear cuenta</Text>
          </Pressable>

          {__DEV__ ? <Text style={styles.helper}>Backend: {API_BASE_URL}</Text> : null}
        </>
      )}
    </View>
  );
}

function RequestItem({ item, onAccept, onReject, onStart, deciding }) {
  const isPending = item.status === "pending_sampler" && item.sampler_id;
  const isAssigned = item.status === "assigned" && item.sampler_id;
  const isInProgress = item.status === "in_progress" && item.sampler_id;
  const isCompleted = item.status === "completed";
  const stateLabel = isPending
    ? "Pendiente"
    : isInProgress
      ? "En progreso"
      : isCompleted
        ? "Finalizado"
        : "Asignada";
  return (
    <View style={styles.requestItem}>
      <View style={styles.requestHeaderRow}>
        <Text style={styles.reqNumber}>{item.request_number || item.id}</Text>
        <View
          style={[
            styles.requestStateBadge,
            isPending ? styles.requestStatePending : isInProgress ? styles.requestStateInProgress : styles.requestStateAssigned
          ]}
        >
          <Text style={styles.requestStateText}>{stateLabel}</Text>
        </View>
      </View>
      <Text style={styles.reqLine}>CSG: {item.csg_code || "-"}</Text>
      <Text style={styles.reqLine}>Huerto: {item.orchard_name || "-"}</Text>
      <Text style={styles.reqLine}>Fecha: {item.scheduled_date || "-"} {item.scheduled_time || ""}</Text>
      {isPending ? (
        <View style={styles.requestActionsRow}>
          <Pressable
            style={[styles.inlineActionButton, styles.acceptButton, deciding && styles.buttonDisabled]}
            disabled={deciding}
            onPress={() => onAccept(item)}
          >
            <Text style={styles.inlineActionText}>Aceptar</Text>
          </Pressable>
          <Pressable
            style={[styles.inlineActionButton, styles.rejectButton, deciding && styles.buttonDisabled]}
            disabled={deciding}
            onPress={() => onReject(item)}
          >
            <Text style={styles.inlineActionText}>Rechazar</Text>
          </Pressable>
        </View>
      ) : isAssigned ? (
        <View style={styles.requestActionsRow}>
          <Pressable
            style={[styles.inlineActionButton, styles.startButton, deciding && styles.buttonDisabled]}
            disabled={deciding}
            onPress={() => onStart(item)}
          >
            <Text style={styles.inlineActionText}>Iniciar</Text>
          </Pressable>
        </View>
      ) : isInProgress ? (
        <View style={styles.requestActionsRow}>
          <Pressable
            style={[styles.inlineActionButton, styles.completeButton, deciding && styles.buttonDisabled]}
            disabled={deciding}
            onPress={() => onStart(item)}
          >
            <Text style={styles.inlineActionText}>Llenar solicitud</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function RequestsView({ token }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requests, setRequests] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [decidingId, setDecidingId] = useState("");
  const [executionModalItem, setExecutionModalItem] = useState(null);
  const [executionForm, setExecutionForm] = useState(getInitialExecutionForm());
  const [executionDrafts, setExecutionDrafts] = useState({});
  const [executionError, setExecutionError] = useState("");

  const getRequestDateTimeValue = (item) => {
    const dateValue = String(item?.scheduled_date || "").trim();
    if (!dateValue) return Number.POSITIVE_INFINITY;
    const timeValue = String(item?.scheduled_time || "00:00").trim() || "00:00";
    const dateTime = new Date(`${dateValue}T${timeValue}`);
    const parsed = dateTime.getTime();
    return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
  };

  const reload = async () => {
    setLoading(true);
    setError("");
    try {
      const [requestsData, notificationsData] = await Promise.all([
        listSamplingRequests(token),
        listNotifications(token, true),
      ]);
      const sortedRequests = (Array.isArray(requestsData) ? requestsData : [])
        .slice()
        .sort((a, b) => getRequestDateTimeValue(a) - getRequestDateTimeValue(b));
      setRequests(sortedRequests);
      setNotifications(Array.isArray(notificationsData) ? notificationsData : []);
    } catch (err) {
      setError(err.message || "No fue posible cargar solicitudes");
    } finally {
      setLoading(false);
    }
  };

  const markRead = async (notificationId) => {
    try {
      await markNotificationRead(token, notificationId);
      setNotifications((prev) => prev.filter((item) => item.id !== notificationId));
    } catch (err) {
      setError(err.message || "No fue posible actualizar notificación");
    }
  };

  const handleDecision = async (item, decision) => {
    setDecidingId(item.id);
    setError("");
    try {
      await decideSamplingRequest(token, item.id, decision);
      await reload();
    } catch (err) {
      setError(err.message || "No fue posible responder la solicitud");
    } finally {
      setDecidingId("");
    }
  };

  const openExecutionModal = (item) => {
    setExecutionModalItem(item);
    setExecutionForm(executionDrafts[item.id] || getInitialExecutionForm());
    setExecutionError("");
  };

  const validateExecutionForm = () => {
    const requiredKeys = [
      "field_condition",
      "has_erosion",
      "phenological_stage",
      "recent_weather",
      "irrigation",
      "drift_risk",
      "visible_residues",
      "perimeter_closure",
      "sample_count",
      "sample_quantity",
      "temperature_c",
      "container_type",
      "sample_delivery",
    ];
    const missing = requiredKeys.some((key) => !String(executionForm[key] ?? "").trim());
    if (missing) return "Completa todos los campos requeridos";

    if (executionForm.container_type === "Otro" && !executionForm.container_type_other.trim()) {
      return "Ingresa el detalle de tipo de contenedor";
    }
    if (executionForm.sample_delivery === "Otro" && !executionForm.sample_delivery_other.trim()) {
      return "Ingresa el detalle de entrega de muestra";
    }

    const sampleCount = Number(executionForm.sample_count);
    const sampleQuantity = Number(executionForm.sample_quantity);
    const temperature = Number(executionForm.temperature_c);
    if (!Number.isFinite(sampleCount) || sampleCount < 0 || !Number.isInteger(sampleCount)) {
      return "N° de muestras debe ser un número entero mayor o igual a 0";
    }
    if (!Number.isFinite(sampleQuantity) || sampleQuantity < 0) {
      return "Litros o Kg debe ser un número mayor o igual a 0";
    }
    if (!Number.isFinite(temperature)) {
      return "Temperatura debe ser un número válido";
    }
    return "";
  };

  const handleComplete = async () => {
    if (!executionModalItem) return;
    const validationError = validateExecutionForm();
    if (validationError) {
      setExecutionError(validationError);
      return;
    }

    const payload = {
      field_condition: executionForm.field_condition,
      has_erosion: executionForm.has_erosion,
      phenological_stage: executionForm.phenological_stage,
      recent_weather: executionForm.recent_weather,
      irrigation: executionForm.irrigation,
      drift_risk: executionForm.drift_risk,
      visible_residues: executionForm.visible_residues,
      perimeter_closure: executionForm.perimeter_closure,
      sample_count: Number(executionForm.sample_count),
      sample_quantity: Number(executionForm.sample_quantity),
      temperature_c: Number(executionForm.temperature_c),
      container_type: executionForm.container_type,
      container_type_other: executionForm.container_type_other.trim(),
      sample_delivery: executionForm.sample_delivery,
      sample_delivery_other: executionForm.sample_delivery_other.trim(),
    };

    setDecidingId(executionModalItem.id);
    setError("");
    try {
      await completeSamplingRequest(token, executionModalItem.id, payload);
      setExecutionModalItem(null);
      setExecutionForm(getInitialExecutionForm());
      setExecutionDrafts((prev) => {
        const next = { ...prev };
        delete next[executionModalItem.id];
        return next;
      });
      setExecutionError("");
      await reload();
    } catch (err) {
      const message = err.message || "No fue posible enviar la ejecución";
      setExecutionError(message);
      setError(message);
    } finally {
      setDecidingId("");
    }
  };

  const handleStart = async (item) => {
    setDecidingId(item.id);
    setError("");
    try {
      await startSamplingRequest(token, item.id);
      await reload();
    } catch (err) {
      setError(err.message || "No fue posible iniciar la solicitud");
    } finally {
      setDecidingId("");
    }
  };

  const handleReject = (item) => {
    Alert.alert(
      "Rechazar solicitud",
      `¿Deseas rechazar ${item.request_number || item.id}?`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Rechazar", style: "destructive", onPress: () => handleDecision(item, "reject") },
      ]
    );
  };

  useEffect(() => {
    reload();
  }, []);

  if (loading) {
    return <ActivityIndicator size="large" color="#047857" style={{ marginTop: 24 }} />;
  }

  return (
    <View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notifications.length > 0 ? (
        <View style={styles.notificationList}>
          {notifications.map((item) => (
            <View key={item.id} style={styles.notificationCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.notificationTitle}>{item.title}</Text>
                <Text style={styles.notificationMessage}>{item.message}</Text>
              </View>
              <Pressable style={styles.notificationReadButton} onPress={() => markRead(item.id)}>
                <Text style={styles.notificationReadButtonText}>Leído</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <RequestItem
            item={item}
            deciding={decidingId === item.id}
            onAccept={(row) => handleDecision(row, "accept")}
            onReject={handleReject}
            onStart={(row) => {
              if (row.status === "assigned") {
                handleStart(row);
                return;
              }
              openExecutionModal(row);
            }}
          />
        )}
        contentContainerStyle={{ gap: 10, paddingBottom: 12 }}
        ListEmptyComponent={<Text style={styles.helper}>No hay solicitudes disponibles.</Text>}
      />
      <ExecutionStartModal
        visible={Boolean(executionModalItem)}
        item={executionModalItem}
        form={executionForm}
        error={executionError}
        saving={Boolean(executionModalItem && decidingId === executionModalItem.id)}
        onClose={() => {
          if (decidingId) return;
          setExecutionModalItem(null);
          setExecutionError("");
        }}
        onChange={(field, value) => {
          setExecutionForm((prev) => {
            const next = {
              ...prev,
              [field]: value,
            };
            if (executionModalItem?.id) {
              setExecutionDrafts((drafts) => ({
                ...drafts,
                [executionModalItem.id]: next,
              }));
            }
            return next;
          });
        }}
        onSubmit={handleComplete}
      />
    </View>
  );
}

function jobApprovalLabel(status) {
  if (status === "pending_sampler") return "Pendiente de aprobación";
  return "Aceptado";
}

function jobApprovalStyle(status) {
  if (status === "pending_sampler") return styles.jobStatusPending;
  return styles.jobStatusAccepted;
}

function JobsView({ token }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [jobs, setJobs] = useState([]);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDateKey, setSelectedDateKey] = useState("");

  const reload = async () => {
    setLoading(true);
    setError("");
    try {
      const items = await listSamplingRequests(token);
      const rows = Array.isArray(items) ? items : [];
      const assignedJobs = rows.filter((item) => {
        if (!item?.sampler_id) return false;
        return [
          "pending_sampler",
          "assigned",
          "in_progress",
          "completed",
          "with_incidents",
        ].includes(item.status);
      });
      setJobs(assignedJobs);
      if (!selectedDateKey) {
        const today = new Date();
        const month = String(today.getMonth() + 1).padStart(2, "0");
        const day = String(today.getDate()).padStart(2, "0");
        setSelectedDateKey(`${today.getFullYear()}-${month}-${day}`);
      }
    } catch (err) {
      setError(err.message || "No fue posible cargar trabajos");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  if (loading) {
    return <ActivityIndicator size="large" color="#047857" style={{ marginTop: 24 }} />;
  }

  const monthLabel = currentMonth.toLocaleDateString("es-CL", { month: "long", year: "numeric" });
  const weekLabels = ["L", "M", "M", "J", "V", "S", "D"];

  const toDateKey = (dateValue) => {
    const y = dateValue.getFullYear();
    const m = String(dateValue.getMonth() + 1).padStart(2, "0");
    const d = String(dateValue.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
  const firstWeekday = (new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay() + 6) % 7;
  const calendarCells = [];
  for (let i = 0; i < firstWeekday; i += 1) calendarCells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    calendarCells.push(new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day));
  }
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  const jobsByDate = jobs.reduce((acc, item) => {
    const dateKey = item.scheduled_date || "";
    if (!dateKey) return acc;
    if (!acc[dateKey]) acc[dateKey] = { pending: 0, accepted: 0, items: [] };
    if (item.status === "pending_sampler") acc[dateKey].pending += 1;
    else acc[dateKey].accepted += 1;
    acc[dateKey].items.push(item);
    return acc;
  }, {});

  const selectedDayJobs = selectedDateKey ? (jobsByDate[selectedDateKey]?.items || []) : [];

  const changeMonth = (offset) => {
    setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + offset, 1));
  };

  return (
    <View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.calendarCard}>
        <View style={styles.calendarHeader}>
          <Pressable style={styles.calendarNavButton} onPress={() => changeMonth(-1)}>
            <Text style={styles.calendarNavText}>{"<"}</Text>
          </Pressable>
          <Text style={styles.calendarMonthLabel}>{monthLabel}</Text>
          <Pressable style={styles.calendarNavButton} onPress={() => changeMonth(1)}>
            <Text style={styles.calendarNavText}>{">"}</Text>
          </Pressable>
        </View>

        <View style={styles.calendarWeekRow}>
          {weekLabels.map((label, idx) => (
            <Text key={`${label}-${idx}`} style={styles.calendarWeekLabel}>{label}</Text>
          ))}
        </View>

        <View style={styles.calendarGrid}>
          {calendarCells.map((dateValue, idx) => {
            if (!dateValue) return <View key={`empty-${idx}`} style={styles.calendarDayCellEmpty} />;
            const key = toDateKey(dateValue);
            const dayData = jobsByDate[key] || { pending: 0, accepted: 0 };
            const isSelected = key === selectedDateKey;
            return (
              <Pressable
                key={key}
                style={[styles.calendarDayCell, isSelected && styles.calendarDayCellSelected]}
                onPress={() => setSelectedDateKey(key)}
              >
                <Text style={styles.calendarDayNumber}>{dateValue.getDate()}</Text>
                <View style={styles.calendarDotsRow}>
                  {dayData.accepted > 0 ? <View style={styles.calendarDotAccepted} /> : null}
                  {dayData.pending > 0 ? <View style={styles.calendarDotPending} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.jobsLegendRow}>
        <View style={styles.jobsLegendItem}>
          <View style={styles.calendarDotAccepted} />
          <Text style={styles.jobsLegendText}>Aceptados</Text>
        </View>
        <View style={styles.jobsLegendItem}>
          <View style={styles.calendarDotPending} />
          <Text style={styles.jobsLegendText}>Pendientes</Text>
        </View>
      </View>

      <Text style={[styles.label, { marginTop: 8 }]}>
        Trabajos del día {selectedDateKey || "-"}
      </Text>
      {selectedDayJobs.length === 0 ? (
        <Text style={styles.helper}>Sin trabajos para la fecha seleccionada.</Text>
      ) : (
        <FlatList
          data={selectedDayJobs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ gap: 10, paddingBottom: 12 }}
          renderItem={({ item }) => (
            <View style={styles.requestItem}>
              <View style={styles.jobHeaderRow}>
                <Text style={styles.reqNumber}>{item.request_number || item.id}</Text>
                <View style={[styles.jobStatusBadge, jobApprovalStyle(item.status)]}>
                  <Text style={styles.jobStatusText}>{jobApprovalLabel(item.status)}</Text>
                </View>
              </View>
              <Text style={styles.reqLine}>CSG: {item.csg_code || "-"}</Text>
              <Text style={styles.reqLine}>Huerto: {item.orchard_name || "-"}</Text>
              <Text style={styles.reqLine}>Hora: {item.scheduled_time || "-"}</Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

function ProfileField({ label, value, onChangeText, placeholder = "", editable = true }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, !editable && styles.inputDisabled]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        editable={editable}
      />
    </View>
  );
}

function ProfileView({ token, user, onLogout }) {
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [countriesCatalog, setCountriesCatalog] = useState([]);
  const [showCountrySuggestions, setShowCountrySuggestions] = useState(false);
  const [regionsCatalog, setRegionsCatalog] = useState([]);
  const [regionQuery, setRegionQuery] = useState("");
  const [showRegionSuggestions, setShowRegionSuggestions] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [profile, setProfile] = useState({
    rut_dni: "",
    first_names: "",
    last_names: "",
    experience_description: "",
    email: "",
    phone: "",
    country: user?.country || "",
    regions: [],
    certificates: []
  });

  const loadProfile = async () => {
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      const data = await getMySamplerProfile(token);
      setProfile({
        rut_dni: data.rut_dni || "",
        first_names: data.first_names || "",
        last_names: data.last_names || "",
        experience_description: data.experience_description || "",
        email: data.email || "",
        phone: data.phone || "",
        country: data.country || "",
        regions: Array.isArray(data.regions) ? data.regions : (data.region ? [data.region] : []),
        certificates: Array.isArray(data.certificates) ? data.certificates : []
      });
    } catch (err) {
      setError(err.message || "No fue posible cargar el perfil");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  useEffect(() => {
    listPublicCountries()
      .then((items) => setCountriesCatalog(Array.isArray(items) ? items : []))
      .catch(() => setCountriesCatalog([]));
  }, []);

  useEffect(() => {
    if (!profile.country) {
      setRegionsCatalog([]);
      return;
    }
    listPublicRegions(profile.country)
      .then((items) => setRegionsCatalog(Array.isArray(items) ? items : []))
      .catch(() => setRegionsCatalog([]));
  }, [profile.country]);

  const saveProfile = async () => {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const updated = await updateMySamplerProfile(token, {
        rut_dni: profile.rut_dni,
        first_names: profile.first_names,
        last_names: profile.last_names,
        experience_description: profile.experience_description,
        email: profile.email,
        phone: profile.phone,
        country: profile.country,
        regions: profile.regions
      });
      setProfile((prev) => ({
        ...prev,
        certificates: Array.isArray(updated.certificates) ? updated.certificates : prev.certificates
      }));
      setSuccess("Perfil actualizado");
      setIsEditing(false);
    } catch (err) {
      setError(err.message || "No fue posible guardar");
    } finally {
      setSaving(false);
    }
  };

  const uploadCertificate = async () => {
    setUploading(true);
    setError("");
    setSuccess("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false
      });
      if (picked.canceled) {
        setUploading(false);
        return;
      }
      const file = picked.assets?.[0];
      if (!file?.uri) {
        throw new Error("No se pudo leer el archivo seleccionado");
      }

      const base64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64
      });

      await uploadMySamplerCertificate(token, {
        file_name: file.name || "certificado.pdf",
        content_base64: base64
      });
      setSuccess("Certificado cargado");
      await loadProfile();
    } catch (err) {
      setError(err.message || "No fue posible cargar el certificado");
    } finally {
      setUploading(false);
    }
  };

  const deleteCertificate = (certificateId) => {
    Alert.alert(
      "Eliminar certificado",
      "Esta accion eliminara el PDF cargado. ¿Deseas continuar?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            setError("");
            setSuccess("");
            try {
              await deleteMySamplerCertificate(token, certificateId);
              setSuccess("Certificado eliminado");
              await loadProfile();
            } catch (err) {
              setError(err.message || "No fue posible eliminar el certificado");
            }
          }
        }
      ]
    );
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#047857" style={{ marginTop: 24 }} />;
  }

  return (
    <ScrollView contentContainerStyle={styles.profileScrollContent} keyboardShouldPersistTaps="always">
      <View style={styles.profileContentInner}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}

      <View style={styles.actionsRow}>
        <Pressable
          style={styles.linkButton}
          onPress={() => {
            setIsEditing((prev) => !prev);
            setShowCountrySuggestions(false);
            setShowRegionSuggestions(false);
            setSuccess("");
            setError("");
          }}
        >
          <Text style={styles.linkButtonText}>{isEditing ? "Cancelar" : "Editar"}</Text>
        </Pressable>
        <Pressable style={styles.linkButton} onPress={onLogout}>
          <Text style={styles.linkButtonText}>Cerrar sesion</Text>
        </Pressable>
      </View>

      <ProfileField
        label="RUT / DNI"
        value={profile.rut_dni}
        onChangeText={(value) => setProfile((prev) => ({ ...prev, rut_dni: value }))}
        editable={false}
      />
      <ProfileField
        label="Nombre(s)"
        value={profile.first_names}
        onChangeText={(value) => setProfile((prev) => ({ ...prev, first_names: value }))}
        editable={isEditing}
      />
      <ProfileField
        label="Apellidos"
        value={profile.last_names}
        onChangeText={(value) => setProfile((prev) => ({ ...prev, last_names: value }))}
        editable={isEditing}
      />
      <ProfileField
        label="Descripcion de experiencia (opcional)"
        value={profile.experience_description}
        onChangeText={(value) => setProfile((prev) => ({ ...prev, experience_description: value }))}
        editable={isEditing}
      />
      <ProfileField
        label="Email"
        value={profile.email}
        onChangeText={(value) => setProfile((prev) => ({ ...prev, email: value }))}
        editable={false}
      />
      <ProfileField
        label="Telefono"
        value={profile.phone}
        onChangeText={(value) => setProfile((prev) => ({ ...prev, phone: value }))}
        editable={isEditing}
      />
      <Text style={styles.label}>Pais</Text>
      {isEditing ? (
        <>
          <TextInput
            style={styles.input}
            value={profile.country}
            onChangeText={(value) => {
              setProfile((prev) => ({ ...prev, country: value, regions: [] }));
              setShowCountrySuggestions(true);
              setRegionQuery("");
              setShowRegionSuggestions(false);
            }}
            onFocus={() => setShowCountrySuggestions(true)}
            placeholder="Escribe para buscar"
          />
          {showCountrySuggestions && profile.country.trim().length > 0 && countriesCatalog.length > 0 ? (
            <View style={styles.suggestionsBox}>
              {countriesCatalog
                .filter((country) => country.toLowerCase().includes(profile.country.trim().toLowerCase()))
                .slice(0, 8)
                .map((country) => (
                  <Pressable
                    key={country}
                    onPressIn={() => {
                      setProfile((prev) => ({ ...prev, country, regions: [] }));
                      setShowCountrySuggestions(false);
                      setRegionQuery("");
                      setShowRegionSuggestions(false);
                    }}
                    style={styles.suggestionItem}
                  >
                    <Text>{country}</Text>
                  </Pressable>
                ))}
            </View>
          ) : null}
        </>
      ) : (
        <TextInput style={[styles.input, styles.inputDisabled]} value={profile.country} editable={false} />
      )}
      <Text style={[styles.label, styles.regionMultiLabel]}>Estado / Region (multiple)</Text>
      {isEditing ? (
        <>
          <TextInput
            style={styles.input}
            value={regionQuery}
            onChangeText={(value) => {
              setRegionQuery(value);
              setShowRegionSuggestions(true);
            }}
            onFocus={() => setShowRegionSuggestions(true)}
            placeholder="Escribe para agregar regiones"
          />
          {regionQuery.trim().length > 0 && regionsCatalog.length > 0 && showRegionSuggestions ? (
            <View style={styles.suggestionsBox}>
              {regionsCatalog
                .filter((region) => region.toLowerCase().includes(regionQuery.trim().toLowerCase()))
                .filter((region) => !profile.regions.includes(region))
                .slice(0, 8)
                .map((region) => (
                  <Pressable
                    key={region}
                    onPressIn={() => {
                      setProfile((prev) => ({ ...prev, regions: [...prev.regions, region] }));
                      setRegionQuery("");
                      setShowRegionSuggestions(false);
                    }}
                    style={styles.suggestionItem}
                  >
                    <Text>{region}</Text>
                  </Pressable>
                ))}
            </View>
          ) : null}
        </>
      ) : null}
      {profile.regions.length > 0 ? (
        <View style={styles.selectedList}>
          {profile.regions.map((region) => (
            <View key={region} style={styles.selectedListItem}>
              <Text style={styles.selectedListText}>{region}</Text>
              {isEditing ? (
                <Pressable
                  hitSlop={10}
                  onPress={() =>
                    setProfile((prev) => ({
                      ...prev,
                      regions: prev.regions.filter((item) => item !== region),
                    }))
                  }
                >
                  <Text style={styles.selectedListRemove}>X</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.helper}>Sin regiones seleccionadas.</Text>
      )}

      <View style={{ marginTop: 8 }}>
        <Text style={styles.label}>Certificados (PDF)</Text>
        {isEditing ? (
          <Pressable
            style={[styles.linkButton, uploading && styles.buttonDisabled, { alignSelf: "flex-start", marginTop: 6 }]}
            disabled={uploading}
            onPress={uploadCertificate}
          >
            <Text style={styles.linkButtonText}>{uploading ? "Subiendo..." : "Cargar PDF"}</Text>
          </Pressable>
        ) : null}
        <View style={{ marginTop: 10, gap: 6 }}>
          {profile.certificates.length === 0 ? (
            <Text style={styles.helper}>Sin certificados cargados.</Text>
          ) : (
            profile.certificates.map((item) => (
              <View key={item.id} style={styles.certificateRow}>
                <Text style={[styles.reqLine, { flex: 1 }]}>- {item.file_name}</Text>
                {isEditing ? (
                  <Pressable
                    style={[styles.linkButton, styles.deleteButton]}
                    onPress={() => deleteCertificate(item.id)}
                  >
                    <Text style={styles.deleteButtonText}>Eliminar</Text>
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
        </View>
      </View>

      {isEditing ? (
        <Pressable
          style={[styles.button, saving && styles.buttonDisabled, { marginTop: 18 }]}
          disabled={saving}
          onPress={saveProfile}
        >
          <Text style={styles.buttonText}>{saving ? "Guardando..." : "Guardar perfil"}</Text>
        </Pressable>
      ) : null}
      </View>
    </ScrollView>
  );
}

function Tabs({ active, onChange }) {
  const items = [
    { key: "requests", label: "Solicitudes", icon: "≡" },
    { key: "jobs", label: "Calendario", icon: "▦" },
    { key: "profile", label: "Mi Perfil", icon: "◉" },
  ];
  return (
    <View style={styles.tabsRow}>
      {items.map((item) => {
        const isActive = active === item.key;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            style={[styles.tabButton, isActive && styles.tabButtonActive]}
          >
            <Text style={[styles.tabIconText, isActive && styles.tabIconTextActive]}>{item.icon}</Text>
            <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function AuthenticatedView({ user, token, onLogout, forceRequestsSignal = 0 }) {
  const [tab, setTab] = useState("requests");
  const [refreshKey, setRefreshKey] = useState(0);
  const subtitle = useMemo(() => {
    return `${user?.full_name || "Usuario"} | ${user?.country || "-"}`;
  }, [user]);

  useEffect(() => {
    if (!forceRequestsSignal) return;
    setTab("requests");
    setRefreshKey((prev) => prev + 1);
  }, [forceRequestsSignal]);

  return (
    <View style={styles.authLayout}>
      <View style={[styles.card, styles.authCard]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Sampler</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              style={styles.iconButton}
              onPress={() => setRefreshKey((prev) => prev + 1)}
              accessibilityRole="button"
              accessibilityLabel="Actualizar"
            >
              <Text style={styles.iconButtonText}>↻</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.tabContent}>
          {tab === "requests" ? (
            <RequestsView key={`requests-${refreshKey}`} token={token} />
          ) : tab === "jobs" ? (
            <JobsView key={`jobs-${refreshKey}`} token={token} />
          ) : (
            <ProfileView key={`profile-${refreshKey}`} token={token} user={user} onLogout={onLogout} />
          )}
        </View>
      </View>

      <Tabs active={tab} onChange={setTab} />
    </View>
  );
}

export default function App() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [error, setError] = useState("");
  const [forceRequestsSignal, setForceRequestsSignal] = useState(0);

  useEffect(() => {
    (async () => {
      const savedTokens = await getAuthTokens();
      let accessToken = savedTokens.accessToken;
      let refreshToken = savedTokens.refreshToken;
      if (!accessToken && !refreshToken) {
        setLoading(false);
        return;
      }
      try {
        if (!accessToken && refreshToken) {
          const refreshed = await refreshSession(refreshToken);
          accessToken = String(refreshed?.access_token || "");
          refreshToken = String(refreshed?.refresh_token || refreshToken);
        }
        if (!accessToken) {
          await clearAuthTokens();
          setLoading(false);
          return;
        }
        const currentUser = await me(accessToken);
        const latest = await getAuthTokens();
        setToken(latest.accessToken || accessToken);
        setUser(currentUser);
      } catch {
        if (refreshToken) {
          try {
            const refreshed = await refreshSession(refreshToken);
            const refreshedAccessToken = String(refreshed?.access_token || "");
            if (!refreshedAccessToken) {
              throw new Error("Invalid refreshed access token");
            }
            const currentUser = await me(refreshedAccessToken);
            const latest = await getAuthTokens();
            setToken(latest.accessToken || refreshedAccessToken);
            setUser(currentUser);
          } catch {
            await clearAuthTokens();
          }
        } else {
          await clearAuthTokens();
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    let cancelled = false;
    (async () => {
      const expoPushToken = await getExpoPushTokenSafe();
      if (!expoPushToken || cancelled) return;
      try {
        await registerPushToken(token, expoPushToken, Platform.OS);
      } catch {
        // Non-blocking: user can keep using the app even if push registration fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, user]);

  useEffect(() => {
    let mounted = true;
    const processResponse = (response) => {
      const data = response?.notification?.request?.content?.data || {};
      if (!data || !mounted) return;
      if (data.target === "requests" || data.request_id) {
        setForceRequestsSignal((prev) => prev + 1);
      }
    };

    const responseSubscription = Notifications.addNotificationResponseReceivedListener(processResponse);
    const receiveSubscription = Notifications.addNotificationReceivedListener((event) => {
      const data = event?.request?.content?.data || {};
      if (data.target === "requests" || data.request_id) {
        setForceRequestsSignal((prev) => prev + 1);
      }
    });
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) processResponse(response);
      })
      .catch(() => {});

    return () => {
      mounted = false;
      responseSubscription.remove();
      receiveSubscription.remove();
    };
  }, []);

  const onLogin = async (email, password) => {
    setLoginLoading(true);
    setError("");
    try {
      const result = await login(email.trim().toLowerCase(), password);
      await setAuthTokens({
        accessToken: String(result?.access_token || ""),
        refreshToken: String(result?.refresh_token || "")
      });
      const latest = await getAuthTokens();
      setToken(latest.accessToken || String(result?.access_token || ""));
      setUser(result.user);
    } catch (err) {
      setError(err.message || "No fue posible autenticar");
    } finally {
      setLoginLoading(false);
    }
  };

  const onRegister = async (payload, options) => {
    if (options?.localError) {
      setError(options.localError);
      return;
    }
    setLoginLoading(true);
    setError("");
    try {
      const result = await registerSampler(payload);
      await setAuthTokens({
        accessToken: String(result?.access_token || ""),
        refreshToken: String(result?.refresh_token || "")
      });
      const latest = await getAuthTokens();
      setToken(latest.accessToken || String(result?.access_token || ""));
      setUser(result.user);
    } catch (err) {
      setError(err.message || "No fue posible registrar usuario");
    } finally {
      setLoginLoading(false);
    }
  };

  const onLogout = async () => {
    const stored = await getAuthTokens();
    if (token && stored.refreshToken) {
      try {
        await logout(token, stored.refreshToken);
      } catch {
        // best effort: local logout still applies if remote logout fails
      }
    }
    await clearAuthTokens();
    setToken("");
    setUser(null);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      {loading ? (
        <View style={styles.centeredContent}>
          <ActivityIndicator size="large" color="#047857" />
        </View>
      ) : user && token ? (
        <View style={styles.screenContent}>
          <AuthenticatedView
            user={user}
            token={token}
            onLogout={onLogout}
            forceRequestsSignal={forceRequestsSignal}
          />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.centeredContent}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <ScrollView
            contentContainerStyle={styles.authScrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <LoginView onLogin={onLogin} onRegister={onRegister} loading={loginLoading} error={error} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
    padding: 16
  },
  centeredContent: {
    flex: 1,
    justifyContent: "center"
  },
  authScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingBottom: 12
  },
  registerScrollContent: {
    flexGrow: 1,
    paddingBottom: 180,
    position: "relative"
  },
  screenContent: {
    flex: 1,
    justifyContent: "flex-start",
    paddingTop: 20
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    maxHeight: "95%"
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#0f172a"
  },
  subtitle: {
    marginTop: 4,
    marginBottom: 8,
    color: "#475569"
  },
  label: {
    marginBottom: 6,
    color: "#334155",
    fontWeight: "500"
  },
  regionMultiLabel: {
    marginTop: 10
  },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#fff"
  },
  inputDisabled: {
    backgroundColor: "#f1f5f9",
    color: "#64748b"
  },
  button: {
    marginTop: 4,
    backgroundColor: "#047857",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center"
  },
  buttonDisabled: {
    opacity: 0.7
  },
  buttonText: {
    color: "#fff",
    fontWeight: "700"
  },
  buttonSecondary: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1"
  },
  buttonSecondaryText: {
    color: "#334155",
    fontWeight: "700"
  },
  registerBackButton: {
    marginTop: 10,
    marginBottom: 28
  },
  helper: {
    marginTop: 12,
    color: "#64748b",
    fontSize: 12
  },
  error: {
    color: "#dc2626",
    marginBottom: 8
  },
  success: {
    color: "#047857",
    marginBottom: 8
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 4
  },
  headerActions: {
    flexDirection: "row",
    gap: 8
  },
  authLayout: {
    flex: 1
  },
  authCard: {
    flex: 1,
    maxHeight: "100%",
    marginBottom: 10
  },
  tabContent: {
    flex: 1
  },
  actionsRow: {
    flexDirection: "row",
    marginBottom: 10,
    gap: 8
  },
  linkButton: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  linkButtonText: {
    color: "#334155",
    fontWeight: "600"
  },
  iconButton: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff"
  },
  iconButtonText: {
    color: "#334155",
    fontWeight: "700",
    fontSize: 18,
    lineHeight: 20
  },
  suggestionsBox: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    marginTop: 6,
    marginBottom: 10,
    maxHeight: 170,
    overflow: "hidden",
    backgroundColor: "#fff",
    zIndex: 3
  },
  selectedList: {
    gap: 8,
    marginTop: 8,
    marginBottom: 10
  },
  selectedListItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "#f8fafc"
  },
  selectedListText: {
    color: "#334155",
    fontWeight: "500"
  },
  selectedListRemove: {
    color: "#b91c1c",
    fontWeight: "700"
  },
  dropdownBackdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    padding: 12
  },
  modalContainer: {
    width: "100%",
    height: "92%"
  },
  modalCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12
  },
  modalScroll: {
    flex: 1
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
    gap: 8
  },
  modalTitle: {
    color: "#0f172a",
    fontSize: 17,
    fontWeight: "700"
  },
  modalScrollContent: {
    paddingBottom: 8
  },
  modalFooter: {
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 10,
    marginTop: 8,
    backgroundColor: "#ffffff"
  },
  modalSubmitButton: {
    marginTop: 0
  },
  executionField: {
    marginBottom: 10
  },
  optionChipContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  optionChip: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#ffffff"
  },
  optionChipSelected: {
    borderColor: "#16a34a",
    backgroundColor: "#dcfce7"
  },
  optionChipText: {
    color: "#334155",
    fontSize: 12,
    fontWeight: "600"
  },
  optionChipTextSelected: {
    color: "#166534"
  },
  suggestionItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0"
  },
  requestItem: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 12,
    backgroundColor: "#f8fafc"
  },
  calendarCard: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 10,
    backgroundColor: "#ffffff",
    marginBottom: 10
  },
  calendarHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10
  },
  calendarNavButton: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  calendarNavText: {
    color: "#334155",
    fontWeight: "700"
  },
  calendarMonthLabel: {
    color: "#0f172a",
    fontWeight: "700",
    textTransform: "capitalize"
  },
  calendarWeekRow: {
    flexDirection: "row",
    marginBottom: 6
  },
  calendarWeekLabel: {
    flex: 1,
    textAlign: "center",
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600"
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap"
  },
  calendarDayCell: {
    width: "14.2857%",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 42,
    borderRadius: 8,
    marginBottom: 4
  },
  calendarDayCellEmpty: {
    width: "14.2857%",
    minHeight: 42
  },
  calendarDayCellSelected: {
    backgroundColor: "#eef2ff"
  },
  calendarDayNumber: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "600"
  },
  calendarDotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: 4
  },
  calendarDotAccepted: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#2563eb"
  },
  calendarDotPending: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#facc15"
  },
  jobsLegendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 6
  },
  jobsLegendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  jobsLegendText: {
    color: "#334155",
    fontSize: 12
  },
  requestActionsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10
  },
  inlineActionButton: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  acceptButton: {
    backgroundColor: "#047857"
  },
  rejectButton: {
    backgroundColor: "#b91c1c"
  },
  startButton: {
    backgroundColor: "#2563eb"
  },
  completeButton: {
    backgroundColor: "#0f766e"
  },
  inlineActionText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 12
  },
  notificationList: {
    gap: 8,
    marginBottom: 12
  },
  notificationCard: {
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 10,
    backgroundColor: "#fffbeb",
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  notificationTitle: {
    color: "#92400e",
    fontWeight: "700",
    marginBottom: 2
  },
  notificationMessage: {
    color: "#78350f",
    fontSize: 12
  },
  notificationReadButton: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6
  },
  notificationReadButtonText: {
    color: "#334155",
    fontWeight: "600",
    fontSize: 12
  },
  reqNumber: {
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 6
  },
  reqLine: {
    color: "#334155",
    marginBottom: 2
  },
  requestHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 8
  },
  requestStateBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  requestStatePending: {
    backgroundColor: "#fef3c7"
  },
  requestStateAssigned: {
    backgroundColor: "#dcfce7"
  },
  requestStateInProgress: {
    backgroundColor: "#fef3c7"
  },
  requestStateText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#334155"
  },
  jobHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 8
  },
  jobStatusBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  jobStatusPending: {
    backgroundColor: "#fef3c7"
  },
  jobStatusAccepted: {
    backgroundColor: "#dcfce7"
  },
  jobStatusText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#334155"
  },
  certificateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  deleteButton: {
    borderColor: "#fecaca",
    backgroundColor: "#fff1f2"
  },
  deleteButtonText: {
    color: "#b91c1c",
    fontWeight: "600"
  },
  tabsRow: {
    flexDirection: "row",
    gap: 8,
    padding: 8,
    paddingBottom: Platform.OS === "android" ? 14 : 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    backgroundColor: "#ffffff",
    marginBottom: Platform.OS === "android" ? 24 : 10
  },
  tabButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingVertical: 8,
    gap: 4,
    alignItems: "center",
    backgroundColor: "#fff"
  },
  tabButtonActive: {
    backgroundColor: "#e2f8ee",
    borderColor: "#10b981"
  },
  tabLabel: {
    color: "#334155",
    fontWeight: "600"
  },
  tabIconText: {
    color: "#475569",
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 18
  },
  tabIconTextActive: {
    color: "#047857"
  },
  profileScrollContent: {
    paddingBottom: 24
  },
  profileContentInner: {
    paddingHorizontal: 4
  },
  tabLabelActive: {
    color: "#047857"
  }
});
