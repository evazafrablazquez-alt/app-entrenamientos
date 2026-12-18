# Mis entrenamientos

App web instalable (PWA) para que un entrenador envíe entrenamientos y su pupila los vea, los marque como hechos y apunte pesos, repeticiones, esfuerzo, comentarios y vídeos.

- **Alojamiento:** GitHub Pages (gratis).
- **Datos, login y vídeos:** Supabase, plan gratuito (1 GB de archivos, 50 MB por vídeo; el proyecto se pausa tras 7 días sin uso y se reactiva desde el panel).

## Puesta en marcha

1. En Supabase, abrir *SQL Editor* y ejecutar `supabase/schema.sql`.
2. Añadir los emails autorizados en la tabla `miembros` (última línea del script).
3. Copiar *Project URL* y la clave *anon/publishable* en `config.js`.
4. En *Authentication > URL Configuration*, poner la dirección de GitHub Pages como *Site URL*.
5. Cuando las dos cuentas estén creadas, desactivar los registros nuevos en *Authentication > Sign In / Providers*.

## Archivos

- `index.html`, `app.js`: la app.
- `sw.js`, `manifest.webmanifest`, `icons/`: lo que la hace instalable.
- `vendor/supabase.js`: cliente oficial de Supabase (v2.120.0).
