# Les 3 Vallées en 3D

Mapa 3D no oficial de pistas, remontes, sitios para comer y webcams de Les 3 Vallées, con Val Thorens como punto de partida. Es una web estática: no necesita servidor ni base de datos.

## Usarlo en local

Hace falta [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install
npm run dev
```

Se abre en `http://localhost:5183`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Tests |
| `npm run build` | Genera la web en `dist/`, lista para subir a cualquier alojamiento estático |
| `npm run data` | Vuelve a descargar relieve, ortofoto y trazados, y regenera `public/data/` |
| `npm run data:build` | Regenera solo `map.json` (por ejemplo, tras editar las webcams) |

Los datos ya están incluidos en `public/data/`, así que no hace falta descargarlos para usar el mapa.

## Publicación

Cada cambio en la rama `main` se publica solo en GitHub Pages mediante `.github/workflows/pages.yml`.

## Webcams

La lista está en `scripts/webcams.json`. Para añadir o corregir una, edita el fichero y lanza `npm run data:build`. Las posiciones son aproximadas.

## Datos en vivo

Al abrirse, la web consulta desde el navegador dos servicios gratuitos, sin claves:

- **Tiempo**: Open-Meteo, para los puntos de `src/site.js` (`WEATHER_SITES`).
- **Estado de pistas y remontes, nieve y aludes**: open-piste, que publica los partes de Lumiplan unas 4 veces al día. Los partes se casan con el mapa por nombre (`LIVE_RESORTS` en `src/site.js`); lo que no casa queda sin estado, nunca como cerrado.

open-piste solo responde a navegadores en local, así que en la web publicada los partes los descarga GitHub Actions (`npm run data:live`, cada 30 minutos de día) y se sirven como `data/live.json`; en local se consulta el servicio directamente. La app se refresca cada 10 minutos. Si un servicio no responde, el mapa sigue funcionando sin ese dato. No hay fuente gratuita de colas en remontes: la ficha de cada remonte enlaza la webcam más cercana.

## Fuentes de datos

- Relieve (RGE ALTI) y ortofoto: © IGN France, Licence Ouverte.
- Pistas, remontes y sitios para comer: © colaboradores de OpenStreetMap, licencia ODbL.
- Webcams: enlaces e imágenes de las estaciones y sus proveedores.
- Tiempo: [Open-Meteo](https://open-meteo.com/), CC BY 4.0, uso no comercial.
- Estado de pistas: [open-piste](https://open-piste.raed.dev), CC BY 4.0, datos originales de los partes de Lumiplan.

El sector de cada pista se asigna con una regla geométrica aproximada, no con el límite oficial. No usar para tomar decisiones de seguridad en montaña.
