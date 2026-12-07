# EcoVida Community — aplicación full-stack

## Aplicación publicada
https://ecovida-community-fullstack-production.up.railway.app

## Repositorio
https://github.com/GianlucasSoto/EcoVida-Community-FullStack

Sitio educativo de conciencia ambiental con frontend adaptable, API REST en Node.js/Express y persistencia real en MySQL 8.4.

No había una rúbrica o documento de requisitos dentro del proyecto original. Por eso se aplicaron requisitos razonables de un proyecto full-stack académico: autenticación, roles, CRUD, validación, persistencia, seguridad básica, pruebas y documentación.

## Funciones incluidas

- Registro, inicio y cierre de sesión.
- Contraseñas protegidas con `bcrypt` y sesión JWT en cookie `HttpOnly`.
- Roles `user` y `admin`, verificados contra la cuenta activa en MySQL.
- Recursos ambientales con listado, búsqueda, detalle, favoritos y CRUD administrativo.
- Reto de siete días con progreso persistente por usuario.
- Formulario de contacto guardado en MySQL y gestión de estados desde el panel.
- Auditoría de las operaciones administrativas sobre recursos.
- Validación en cliente y servidor, SQL parametrizado, Helmet, límites de solicitudes y control de origen.
- Diseño adaptable, navegación accesible y colores suaves.

## Estructura

```text
EcoVida-Fullstack/
├─ public/                 Frontend HTML, CSS, JS e imágenes
├─ server/                 Aplicación Express, rutas y middleware
├─ database/               Esquema y datos iniciales MySQL
├─ scripts/                Inicialización, validación y capturas
├─ test/                   Pruebas reales de integración
├─ docs/                   Proceso y evidencia visual
├─ docker-compose.yml      MySQL reproducible con Docker
├─ .env.example            Variables de entorno de referencia
└─ package.json
```

## Requisitos

- Node.js 20 o superior.
- MySQL 8.4, instalado localmente o mediante Docker Desktop.
- npm.

## Inicio rápido con Docker

Desde la raíz del proyecto:

```powershell
Copy-Item .env.example .env
npm install
docker compose up -d
npm run db:init
npm start
```

Abre `http://127.0.0.1:4174/`.

## Inicio con una instalación local de MySQL

MySQL debe escuchar en `127.0.0.1:3307`. Crea el usuario de desarrollo una sola vez desde una cuenta administradora:

```sql
CREATE DATABASE IF NOT EXISTS ecovida CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'ecovida'@'127.0.0.1' IDENTIFIED BY 'ecovida_dev_password';
GRANT ALL PRIVILEGES ON ecovida.* TO 'ecovida'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Después ejecuta:

```powershell
Copy-Item .env.example .env
npm install
npm run db:init
npm start
```

## Cuenta administrativa de desarrollo

- Correo: `admin@ecovida.local`
- Contraseña: `EcoVidaAdmin2026!`

Estas credenciales son solo para desarrollo. Antes de publicar, cambia `JWT_SECRET`, `DB_PASSWORD` y `ADMIN_PASSWORD` en `.env`; el servidor rechaza los valores predeterminados cuando `NODE_ENV=production`.

## API principal

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| GET | `/api/health` | Público | Estado del servidor y MySQL |
| POST | `/api/auth/register` | Público | Crear cuenta |
| POST | `/api/auth/login` | Público | Iniciar sesión |
| GET | `/api/auth/me` | Usuario | Leer sesión actual |
| POST | `/api/auth/logout` | Usuario | Cerrar sesión |
| GET | `/api/resources` | Público | Listar, buscar y paginar recursos |
| GET | `/api/resources/:slug` | Público | Ver un recurso |
| GET | `/api/challenges/current` | Público | Ver el reto activo |
| GET/PUT | `/api/me/progress...` | Usuario | Consultar o actualizar progreso |
| GET/POST/DELETE | `/api/me/favorites...` | Usuario | Gestionar favoritos |
| POST | `/api/contact` | Público | Guardar un mensaje |
| GET/POST/PUT/DELETE | `/api/admin/resources...` | Admin | CRUD de recursos |
| GET/PATCH | `/api/admin/messages...` | Admin | Gestionar mensajes |
| GET | `/api/admin/stats` | Admin | Estadísticas del panel |

Las respuestas de error usan una estructura uniforme: `{ "error": { "code", "message", "details" } }`.

## Verificación

```powershell
npm run check
npm test
```

Resultado verificado: **10 pruebas aprobadas y 0 fallos** contra la base real `ecovida_test`. Las pruebas cubren autenticación, permisos, recursos, búsqueda, contacto, progreso, favoritos, CRUD, mensajes, auditoría y logout.

Para regenerar las capturas, primero deja la aplicación ejecutándose y luego usa:

```powershell
npm run capture
```

El proceso completo y sus ocho capturas están en [docs/PROCESO-BACKEND.md](docs/PROCESO-BACKEND.md).
