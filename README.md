# AgroSampling

Aplicacion de muestreos con arquitectura independiente:
- `app de solicitudes` (web en `src/`)
- `app de muestreadores` (mobile en `apps/mobile`)
- backend compartido FastAPI (`backend/`)

## Documentacion de handoff

- Documento de entrega a produccion: `docs/HANDOFF_PRODUCCION.md`

## Requisitos

- Node.js 20+
- Python 3.11+

## Variables de entorno (web)

Crear `.env.local` en la raiz:

```bash
VITE_API_BASE_URL=http://127.0.0.1:8000
```

En produccion usar `https://...` para `VITE_API_BASE_URL`.

## Variables de entorno (backend)

Crear `.env` o exportar variables antes de iniciar FastAPI:

```bash
APP_AUTH_SECRET_KEY=replace-with-a-random-32+-character-secret
APP_AUTH_ACCESS_TOKEN_EXP_MINUTES=15
APP_AUTH_REFRESH_TOKEN_EXP_MINUTES=43200
APP_CORS_ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8081,http://localhost:8081
```

`APP_AUTH_SECRET_KEY` es obligatoria y no acepta placeholders inseguros.

## Backend (FastAPI)

```bash
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

- API docs: `http://127.0.0.1:8000/docs`
- DB local: `backend/agro.db`

Usuario admin seed:
- email: `admin@agrosampling.local`
- password: `Admin1234`

Usuario muestreador seed:
- email: `sampler@agrosampling.local`
- password: `Sampler1234`

## App de solicitudes (web)

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

URL: `http://127.0.0.1:5173`

## App de muestreadores (mobile)

```bash
cd apps/mobile
npm install
npm run start:lan
```

Expo:
- URL local: `exp://127.0.0.1:8081`
- iOS Simulator: tecla `i`
- Android Emulator: tecla `a`
- Web Expo: tecla `w`

Publicacion (EAS):

```bash
cd apps/mobile
npm run doctor
npm run build:android
npm run build:ios
```

## Tests

Backend:

```bash
pytest -q
```

Frontend web:

```bash
npm run test:frontend
```

Todo:

```bash
npm run test:all
```
