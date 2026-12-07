# Proceso de creación del back-end de EcoVida

Este documento reúne evidencia reproducible del desarrollo. Las capturas se generaron desde el proyecto local: consultan MySQL, llaman a la API y recorren el sitio en un navegador real.

## 1. Organización del proyecto

El frontend original quedó dentro de `public/`. El servidor, la base de datos, las pruebas y la documentación se separaron en carpetas cortas y claras, sin multiplicar páginas o archivos innecesarios.

![Estructura organizada del proyecto](capturas-backend/01-estructura-proyecto.png)

## 2. Diseño e inicialización de MySQL

Se creó un esquema relacional con claves foráneas, índices y tablas para usuarios, recursos, retos, progreso, favoritos, mensajes y auditoría. `npm run db:init` aplica `schema.sql`, carga `seed.sql` y crea la cuenta administrativa.

![Tablas y registros de MySQL](capturas-backend/02-mysql-tablas.png)

## 3. Servidor y API REST

Express sirve el frontend y expone la API bajo `/api`. El endpoint de salud comprueba la conexión a MySQL y devuelve el nombre y la versión de la base activa.

![API conectada con MySQL](capturas-backend/03-api-health.png)

## 4. Autenticación

Se añadió una sola página para registro e inicio de sesión. Las contraseñas se guardan como hashes de bcrypt; el JWT viaja en una cookie `HttpOnly`, `SameSite=Lax` y segura en producción.

![Página de registro e inicio de sesión](capturas-backend/04-registro-login.png)

## 5. Formulario conectado

El formulario valida los campos en el navegador y nuevamente en el servidor. Los mensajes válidos se guardan en `contact_messages` y aparecen en el panel administrativo.

![Mensaje guardado desde el formulario](capturas-backend/05-contacto-guardado.png)

## 6. Progreso por usuario

Cada miembro tiene su propio progreso. El panel lee las siete acciones desde MySQL y persiste cada cambio en `user_challenge_progress`.

![Progreso personal persistido](capturas-backend/06-progreso-persistente.png)

## 7. Rol administrador y CRUD

El rol se verifica contra la cuenta activa en MySQL. El administrador puede crear, editar y eliminar recursos, consultar estadísticas y cambiar el estado de los mensajes. Cada cambio de recurso queda registrado en `audit_log`.

![CRUD desde el panel administrativo](capturas-backend/07-crud-administrador.png)

## 8. Pruebas finales

La suite usa `node:test` contra una base MySQL separada, `ecovida_test`. No reemplaza la persistencia con mocks. También se validaron enlaces locales, un único `h1` por página y la sintaxis de todos los archivos JavaScript.

![Pruebas de integración aprobadas](capturas-backend/08-pruebas-aprobadas.png)

## Resultado

- 7 páginas HTML navegables y adaptables.
- 8 tablas MySQL con relaciones e índices.
- API REST con autenticación, autorización, validación y respuestas uniformes.
- Panel personal y panel administrativo dentro de una sola página adicional.
- 10 pruebas de integración aprobadas; 0 fallos.
- 8 capturas de evidencia dentro del proyecto.

La salida textual de la verificación está en [evidencia-pruebas.txt](evidencia-pruebas.txt).
