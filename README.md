# Web de igothorvm

Publicada en https://igothorvm.github.io

Los vídeos de YouTube, los clips y los juegos se actualizan solos varias veces por hora.

## Activar la publicación

Settings → Pages → Build and deployment → Source: **GitHub Actions**.

## Activar los clips y juegos de Twitch

1. Entra en https://dev.twitch.tv/console/apps con la cuenta de Twitch (pide tener activada la verificación en dos pasos) y registra una aplicación. En «OAuth Redirect URLs» pon `https://igothorvm.github.io`.
2. En este proyecto, ve a Settings → Secrets and variables → Actions → New repository secret y crea dos:
   - `TWITCH_CLIENT_ID`
   - `TWITCH_CLIENT_SECRET`

No escribas nunca esas claves dentro de los archivos: el proyecto es público.

## Cambiar cosas

- Correo, normas y redes: `index.html`, al final, en `DATOS` y `REDES`.
- Vídeos o clips que no deben salir: la lista `OCULTAR` de `actualizar.mjs`.
