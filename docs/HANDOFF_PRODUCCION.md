# AgroSampling

## 2. Resumen ejecutivo

AgroSampling esta compuesto por tres piezas principales:

1. App web de solicitudes para usuarios administradores o solicitantes.
2. App mobile para muestreadores en iOS/Android.
3. Backend compartido en FastAPI con base de datos SQLite.

### Alcance funcional actual

- Registro y login para usuarios admin.
- Registro y login para muestreadores.
- Catalogos publicos de organizaciones, paises y regiones.
- Gestion de productores, huertos, especies, variedades y muestreadores por organizacion.
- Creacion de solicitudes de muestreo.
- Reasignacion de solicitudes a muestreadores.
- Flujo operativo del muestreador: aceptar/rechazar, iniciar ejecucion y completar con formulario tecnico.
- Perfil del muestreador con carga de certificados.
- Notificaciones internas y registro de push tokens para Expo.

### Estado tecnico actual

- Funciona localmente.
- Tiene pruebas backend y frontend.
- Tiene una base razonable de seguridad para autenticacion.
- Aun no esta preparado como plataforma productiva completa: faltan decisiones de infraestructura, persistencia robusta, CI/CD, observabilidad, estrategia de migraciones y endurecimiento operativo.

### Componentes

#### Web

- Ubicacion: `src/`
- Stack: React 18 + Vite + React Router + React Query + Tailwind + componentes UI Radix
- Funcion principal:
  - Login
  - Dashboard operativo
  - Creacion de solicitudes
  - Consulta de detalle
  - Reasignacion de muestreadores
  - Visualizacion de resultados de ejecucion

#### Mobile

- Ubicacion: `apps/mobile/`
- Stack: Expo + React Native
- Funcion principal:
  - Login de muestreador
  - Consulta de solicitudes asignadas
  - Aceptar o rechazar solicitudes
  - Iniciar ejecucion
  - Completar formulario tecnico
  - Actualizar perfil
  - Cargar y eliminar certificados

#### Backend

- Ubicacion: `backend/`
- Stack: FastAPI + SQLite
- Archivo principal: `backend/main.py`
- Responsabilidades:
  - Autenticacion
  - Catalogos y datos maestros
  - Reglas de negocio del flujo de muestreo
  - Notificaciones
  - Persistencia

## 4. Modelo funcional

### Roles

#### Admin / solicitante

- Pertenece a una organizacion (exportador).
- Puede crear solicitudes de muestreo.
- Puede consultar catalogos de su organizacion (por ejemplo, productos disponibles para determinado productor).
- Puede reasignar solicitudes a muestreadores.
- Puede ver notificaciones y resultados.

#### Muestreador

- Tiene perfil propio.
- No puede consultar catalogos de organizacion.
- Solo puede ver solicitudes que le fueron asignadas.
- Puede aceptar o rechazar una solicitud.
- Puede iniciar y completar la ejecucion.
- Puede administrar su perfil y certificados.

### Flujo principal de una solicitud

1. El admin crea una solicitud.
2. Si no asigna muestreador, la solicitud queda en `draft`.
3. Si asigna muestreador o la reasigna, pasa a `pending_sampler`.
4. El muestreador acepta y pasa a `assigned`.
5. El muestreador inicia y pasa a `in_progress`.
6. El muestreador completa el formulario tecnico y pasa a `completed`.
7. Si el muestreador rechaza, vuelve a `draft` (el exportador debe reasignar la solicitud).

### Estados observados

- `draft`
- `pending_sampler`
- `assigned`
- `in_progress`
- `completed`
- `with_incidents`

Nota: `with_incidents` aparece contemplado en frontend para metricas y visualizacion, pero conviene revisar con el equipo si hoy existe un flujo backend completo para generar ese estado o si quedo preparado para una fase posterior.

## 5. Seguridad implementada

### Backend

- Password hashing con `PBKDF2-HMAC-SHA256`.
- Tokens firmados con HMAC SHA-256.
- Access token y refresh token separados.
- Rotacion de refresh token.
- Validacion de issuer, audience, expiracion y firma.
- Rate limiting de login y registro.
- Aislamiento por organizacion en consultas de negocio.
- Validacion de CSRF para flujo web basado en cookies.

### Web

- Usa cookies `httpOnly` para sesion.
- Usa header `X-Auth-Mode: cookie`.
- Usa token CSRF para requests mutables.
- Refresco de sesion transparente ante `401`.

### Mobile

- Usa bearer tokens.
- Persiste tokens en `SecureStore` con fallback controlado.
- Refresca token automaticamente ante expiracion.
- En modo no desarrollo exige backend en `HTTPS`.

## 6. Persistencia y almacenamiento

### Base de datos

- Motor actual: SQLite
- Archivo por defecto: `backend/agro.db`
- Configurable por `APP_DB_PATH`

### Implicaciones

- Correcto para desarrollo, demos o entornos pequenos.
- No recomendable como base central productiva si habra concurrencia real, replicas, backups administrados o escalamiento horizontal.
- Para produccion se recomienda migrar a PostgreSQL o similar y agregar un sistema formal de migraciones.

### Archivos

- Los certificados de muestreadores se almacenan en filesystem local.
- Ruta configurable: `APP_SAMPLER_CERT_UPLOAD_DIR`

### Implicaciones

- En produccion conviene mover archivos a almacenamiento externo persistente, por ejemplo S3 o equivalente.
- Si se despliega en contenedores efimeros, el filesystem local no es suficiente.

## 7. API disponible

### Salud

- `GET /health`
- `GET /`

### Publico

- `GET /api/public/organizations`
- `GET /api/public/countries`
- `GET /api/public/regions`

### Autenticacion

- `POST /api/auth/register`
- `POST /api/auth/register-sampler`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### Catalogos de negocio

- `GET /api/producers`
- `GET /api/orchards`
- `GET /api/species`
- `GET /api/varieties`
- `GET /api/sample-types`
- `GET /api/samplers`

### Perfil de muestreador

- `GET /api/samplers/me-profile`
- `PUT /api/samplers/me-profile`
- `POST /api/samplers/me-profile/certificates`
- `GET /api/samplers/me-profile/certificates/{certificate_id}`
- `DELETE /api/samplers/me-profile/certificates/{certificate_id}`

### Notificaciones

- `GET /api/notifications`
- `POST /api/notifications/{notification_id}/read`
- `POST /api/push-tokens`

### Solicitudes de muestreo

- `GET /api/sampling-requests`
- `GET /api/sampling-requests/{request_id}`
- `POST /api/sampling-requests`
- `DELETE /api/sampling-requests/{request_id}`
- `POST /api/sampling-requests/{request_id}/reassign-sampler`
- `POST /api/sampling-requests/{request_id}/sampler-decision`
- `POST /api/sampling-requests/{request_id}/sampler-start`
- `POST /api/sampling-requests/{request_id}/sampler-complete`

## 8. Estructura del repositorio

```text
.
├── src/                  # Frontend web
├── apps/mobile/          # App mobile Expo
├── backend/              # API FastAPI + SQLite + scripts de importacion
├── tests/                # Tests backend
├── README.md             # Guia rapida de desarrollo
└── docs/                 # Documentacion de handoff
```

## 9. Ejecucion local

### Requisitos

- Node.js 20+
- Python 3.11+

### Backend

```bash
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Variables importantes:

```bash
APP_AUTH_SECRET_KEY=replace-with-a-random-32+-character-secret
APP_AUTH_ACCESS_TOKEN_EXP_MINUTES=15
APP_AUTH_REFRESH_TOKEN_EXP_MINUTES=43200
APP_CORS_ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8081,http://localhost:8081
APP_DB_PATH=backend/agro.db
APP_SAMPLER_CERT_UPLOAD_DIR=backend/uploads/sampler-certificates
APP_PUSH_ENABLED=1
```

### Web

`.env.local`

```bash
VITE_API_BASE_URL=http://127.0.0.1:8000
```

Ejecucion:

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### Mobile

`apps/mobile/.env`

```bash
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
EXPO_PUBLIC_EAS_PROJECT_ID=<expo-project-id>
```

Ejecucion:

```bash
cd apps/mobile
npm install
npm run start:lan
```

## 10. Datos seed conocidos

### Usuarios

- Admin:
  - `admin@agrosampling.local`
  - `Admin1234`
- Muestreador:
  - `sampler@agrosampling.local`
  - `Sampler1234`

## 11. Calidad y pruebas

### Backend

Comando:

```bash
pytest -q
```

Cobertura funcional observada:

- Registro, login y `me`
- Registro de muestreador y perfil
- Creacion y listado de solicitudes
- Aislamiento por organizacion
- Filtros de especies y variedades por huerto
- Validaciones de seguridad
- Tokens invalidos o expirados
- Politica de password
- Restricciones por rol
- Reglas de negocio para creacion de solicitud

### Frontend web

Comando:

```bash
npm run test:frontend
```

Existen pruebas para:

- Login
- Nueva solicitud
- Detalle de solicitud
- Cliente HTTP

## 12. Recomendaciones para llevar a produccion

### Infraestructura minima recomendada

1. Backend FastAPI desplegado detras de un reverse proxy o balanceador.
2. Base de datos administrada, idealmente PostgreSQL.
3. Almacenamiento externo para certificados.
4. Frontend web desplegado como sitio estatico con configuracion de entorno por ambiente.
5. App mobile publicada con EAS y backend accesible por `HTTPS`.
6. Observabilidad con logs estructurados, metricas y alertas.

### Endurecimiento recomendado antes de salida

1. Sustituir SQLite por PostgreSQL.
2. Incorporar migraciones versionadas.
3. Definir estrategia de secretos por ambiente.
4. Mover uploads a bucket persistente.
5. Definir CORS productivo exacto.
6. Definir dominios, cookies seguras y politica `SameSite`.
7. Agregar monitoreo y trazabilidad.
8. Automatizar CI/CD.
9. Formalizar backup y recuperacion.
10. Revisar cumplimiento para datos personales y documentos cargados.

## 13. Riesgos y gaps actuales

### Riesgo alto

- Base de datos SQLite como almacenamiento principal.
- Archivos en disco local del backend.
- No se observa un sistema formal de migraciones.
- No se observa contenedorizacion ni manifiestos de despliegue dentro del repo.

### Riesgo medio

- El backend concentra mucha logica en `backend/main.py`, lo que dificulta mantenimiento y escalamiento del equipo.
- Las notificaciones push dependen de configuracion correcta de Expo/EAS y credenciales del proyecto.
- No se aprecia una capa dedicada de observabilidad o auditoria.

### Riesgo funcional

- El estado `with_incidents` existe en la experiencia web, pero conviene confirmar su flujo de origen en backend.
- Conviene revisar reglas de negocio faltantes para calendario, resultados y exportaciones si seran requeridas en produccion.

## 14. Plan sugerido de industrializacion

### Fase 1 - Estabilizacion tecnica

- Congelar alcance funcional.
- Confirmar reglas de negocio y catalogos finales.
- Migrar DB a PostgreSQL.
- Implementar migraciones.
- Externalizar archivos.

### Fase 2 - Preparacion de plataforma

- Definir ambientes `dev`, `staging`, `prod`.
- Configurar CI/CD.
- Configurar observabilidad.
- Preparar infraestructura HTTPS y dominios.
- Hacer pruebas integrales de autenticacion, notificaciones y certificados.

### Fase 3 - Salida a produccion

- Prueba UAT con usuarios reales.
- Hardening de seguridad.
- Smoke tests por ambiente.
- Publicacion controlada de mobile.
- Monitoreo intensivo post go-live.
