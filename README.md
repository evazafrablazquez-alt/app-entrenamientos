# VCH Entrenamientos

App web instalable (PWA) para que un entrenador envíe entrenamientos y sus atletas los vean, los marquen y apunten lo que han hecho. Semana y calendario, halterofilia por porcentajes del máximo, hipertrofia con kg, repeticiones y series, marcas, competiciones y avisos.

- **Alojamiento:** GitHub Pages (gratis).
- **Datos, login y vídeos:** Supabase, plan gratuito (1 GB de archivos, 50 MB por vídeo; el proyecto se pausa tras 7 días sin uso y se reactiva desde el panel).

## Puesta en marcha

1. En Supabase, *SQL Editor*, ejecutar en orden `supabase/schema.sql`, `supabase/002_entrenador_atletas.sql`, `supabase/003_semana_maximos_calendario.sql` y `supabase/004_avisos_movil.sql`. En la 004, la dirección de la función lleva el id del proyecto: cambiarla si es otro.
2. Añadir los emails de los entrenadores en la tabla `miembros` con rol `entrenador`. El resto de personas se registra como atleta y se conecta con el código de su entrenador.
3. Copiar *Project URL* y la clave *anon/publishable* en `config.js`.
4. En *Authentication > URL Configuration*, poner la dirección de GitHub Pages como *Site URL*.
5. Para los avisos en el móvil, desplegar `supabase/functions/avisos` sin verificación de JWT. Crea sus propias claves la primera vez y las guarda en la base de datos.

La app funciona también sin la migración 003, pero oculta máximos, competiciones, fotos y mover entrenos; sin la 004, oculta los avisos en el móvil.

## Archivos

- `index.html`, `estilo.css`, `app.js`: la app. `logica.js`: los cálculos, sin pantalla ni red.
- `sw.js`, `manifest.webmanifest`, `icons/`: lo que la hace instalable. Al publicar cambios, subir la versión en `sw.js` y en los `?v=` de `index.html`.
- `vendor/supabase.js`: cliente oficial de Supabase (v2.120.0).

## Pruebas

- `node --test tests/*.test.js`: cálculos.
- `node tests/navegador.cjs [carpeta]`: recorrido completo en un navegador con datos inventados (`tests/demo.js`). Necesita Playwright.
