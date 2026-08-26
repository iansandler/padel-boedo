# 🎾 Pádel Parejo

App interna del grupo para organizar el **abono del jueves**: inscripción que
abre los lunes, cupos por reglas (día de confirmación → menos jugó en el mes →
penalizaciones → ranking), parejas del jueves con pronóstico, resultado y
ranking bayesiano, y la cuenta corriente de la plata ("quien jugó 2 paga 2").
Login con email (código OTP) + nombre. Modo parejas fijas configurable por mes.

Esquemas SQL en orden: `schema.sql` (v1) → `schema-v2` → `schema-v3` → `wipe.sql`
(arranque de cero) → `schema-v4`. Plantilla de email "Magic Link" debe incluir
`{{ .Token }}`.

## Cómo funciona el ranking

- Motor [openskill](https://github.com/philihp/openskill.js) (modelo Weng-Lin,
  equivalente abierto de TrueSkill de Xbox). Cada jugador tiene una habilidad
  estimada (μ) y una incertidumbre (σ).
- **Cada set es una observación independiente**, con peso extra según el margen
  de games (un 6-0 mueve más que un 7-6). Por eso da igual que jueguen 1, 2 o 3
  sets, o el formato torneo de 8 rotando.
- El crédito de cada victoria se reparte según lo esperado: un jugador flojo que
  solo gana cuando juega con el crack no sube — el mérito se lo lleva el crack
  (siempre que las parejas roten, que es lo que hace el grupo).
- Puntaje visible: estimación conservadora, todos arrancan en **1000**. Sube por
  ganar y por acumular evidencia. Mientras un jugador tiene pocos partidos
  aparece como "calibrando".
- Los partidos son la fuente de verdad: editar o borrar uno recalcula todo el
  ranking desde cero (es instantáneo).

## Arquitectura v2 (multi-grupo)

Cualquier persona crea SU grupo e invita con un código de 6 letras (o link
`/unirse/CODIGO`). Identidad invisible: sesión anónima de Supabase creada
automáticamente — nadie ve una pantalla de login. En Ajustes se puede vincular
un email (opcional) para recuperar la cuenta en otro dispositivo, y eliminar la
cuenta (requisito de App Store). La seguridad entre grupos es RLS real de
Postgres: cada usuario solo lee/escribe los grupos donde es miembro.

## Contribuir (para los del grupo 🎾)

1. Cloná el repo y corré:

   ```bash
   npm install
   npm run dev
   ```

   **No necesitás credenciales de nada**: en desarrollo la app corre en "modo
   local" (datos de prueba en tu navegador). Registrate con cualquier nombre y
   jugá con todas las pantallas.

2. Creá una rama (`git checkout -b mi-mejora`), hacé tu cambio, y verificá:

   ```bash
   npm test
   npm run lint
   npm run build
   ```

3. Abrí un **Pull Request**. El CI corre los tests solo, y Vercel genera una
   **URL de prueba** propia de tu PR para que se pueda probar en vivo.

4. Ian lo revisa y aprueba → se deploya solo a producción. Nada entra a `main`
   sin su aprobación.

Mapa del código: `src/lib/` (motores puros y testeados: rating, prioridades,
plata, matchmaker) · `src/pages/` (pantallas) · `src/store/` (persistencia
local/Supabase) · `supabase/` (esquemas SQL) · `src/lib/*.test.ts` (tests).

Tests: `npm test`.

## Configuración de Supabase (una vez)

1. Ejecutar `supabase/schema-v2.sql` completo en el SQL Editor (es idempotente;
   migra los datos v1 al grupo con código `PADEL`).
2. Authentication → Sign In / Up → habilitar **Anonymous sign-ins** (y Email).
3. Authentication → Email Templates → en **Magic Link** y **Change Email
   Address**, incluir el código OTP en el cuerpo, por ejemplo:
   `<p>Tu código de Pádel Parejo: <b>{{ .Token }}</b></p>`
4. Env vars (en Vercel y en `.env.production` local):

   ```
   VITE_SUPABASE_URL=https://TUPROYECTO.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```

## Deploy (Vercel, gratis)

1. Subir este repo a GitHub.
2. En [vercel.com](https://vercel.com): New Project → importar el repo (detecta
   Vite solo).
3. En Environment Variables agregar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. Deploy → compartir el link por WhatsApp. En el celular: menú del navegador →
   **"Agregar a pantalla de inicio"** y queda instalada como app (PWA).

> Seguridad del MVP: cualquiera con el link + código de grupo puede cargar
> partidos. Es una barrera de fricción, no seguridad real — suficiente para un
> grupo de amigos. Cuentas y multi-grupo llegan en la fase de apertura.

## Estructura

- `src/lib/ratings.ts` — motor de rating (recompute total, event sourcing)
- `src/lib/matchmaker.ts` — sugerencias de parejas (4 jugadores y 8 con 2 canchas)
- `src/lib/ratings.test.ts` — tests con temporadas simuladas (incluye el caso "carreo")
- `src/store/` — persistencia: localStorage o Supabase según env vars
- `src/pages/` — Ranking, Armar, Cargar, Historial, Jugadores, Detalle de jugador
- `supabase/schema.sql` — esquema de la base compartida

## Roadmap

- **Fase 2**: modo torneo-rotación asistido para 8, stats avanzadas de química,
  ajustes del modelo con feedback real.
- **Fase 3**: cuentas + multi-grupo (auth de Supabase), empaquetado con Capacitor
  para Play Store / App Store, otros deportes.
