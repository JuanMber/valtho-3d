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

## Fuentes de datos

- Relieve (RGE ALTI) y ortofoto: © IGN France, Licence Ouverte.
- Pistas, remontes y sitios para comer: © colaboradores de OpenStreetMap, licencia ODbL.
- Webcams: enlaces e imágenes de las estaciones y sus proveedores.

El sector de cada pista se asigna con una regla geométrica aproximada, no con el límite oficial. No usar para tomar decisiones de seguridad en montaña.
