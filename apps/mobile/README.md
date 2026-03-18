# AgroSampling Muestreadores (iOS/Android)

App mobile de muestreadores con Expo, preparada para flujo de publicacion.

## Desarrollo local

1. Instalar dependencias:

```bash
cd apps/mobile
npm install
```

2. Crear `apps/mobile/.env`:

```bash
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
EXPO_PUBLIC_EAS_PROJECT_ID=<tu-project-id-de-eas>
```

Notas:
- iOS Simulator: `http://127.0.0.1:8000`
- Android Emulator: `http://10.0.2.2:8000`
- Dispositivo fisico: `http://<tu-ip-local>:8000`
- `EXPO_PUBLIC_EAS_PROJECT_ID` se usa para registrar push token en Expo.

3. Levantar backend y app:

```bash
uvicorn backend.main:app --reload
cd apps/mobile
npm run start:lan
```

## Seguridad y arquitectura aplicadas

- Token de sesion en `SecureStore` (Keychain iOS / Encrypted Shared Preferences Android) con fallback controlado.
- Timeout de red en cliente API para evitar requests colgados.
- En modo no desarrollo (`release`), la API exige `HTTPS`.
- Configuracion por ambiente (`development`, `preview`, `production`) con `APP_VARIANT`.
- Registro automatico de `ExpoPushToken` al iniciar sesion para notificaciones push reales.

## Configuracion de release

La configuracion vive en:
- `apps/mobile/app.config.js`
- `apps/mobile/eas.json`

Perfiles:
- `development`: cliente de desarrollo
- `preview`: build interna de prueba
- `production`: build para stores

## Comandos de publicacion

```bash
cd apps/mobile
npm run doctor
npx eas login
npm run build:android
npm run build:ios
```

Env recomendado para produccion:

```bash
APP_VARIANT=production
EXPO_PUBLIC_API_BASE_URL=https://api.tudominio.com
EXPO_PUBLIC_EAS_PROJECT_ID=<project-id>
```

## Checklist antes de enviar a stores

- Definir backend productivo con TLS/HTTPS.
- Configurar iconos, splash y screenshots reales de la app.
- Publicar Privacy Policy y Terms (URL publicas).
- Completar formularios de privacidad:
  - App Store Connect: App Privacy
  - Google Play Console: Data safety
- Probar flujos criticos en dispositivos reales (login, perfil, certificados PDF).
- Subir build con numero de version/build incrementado.
