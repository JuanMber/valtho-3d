// Thin wrapper over the browser Geolocation API. The position never leaves the device.

const WATCH_OPTIONS = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };

/**
 * @param {object} handlers
 * @param {(fix: {lon: number, lat: number, accuracy: number}) => void} handlers.onFix
 * @param {(code: number) => void} handlers.onError GeolocationPositionError code, or 0 if unsupported
 */
export function createLocator({ onFix, onError }) {
  let watchId = null;

  function stop() {
    if (watchId === null) return;
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  function start() {
    if (!('geolocation' in navigator)) {
      onError(0);
      return;
    }
    stop();
    watchId = navigator.geolocation.watchPosition(
      ({ coords }) => onFix({ lon: coords.longitude, lat: coords.latitude, accuracy: coords.accuracy }),
      (error) => {
        stop();
        onError(error.code);
      },
      WATCH_OPTIONS,
    );
  }

  return { start, stop };
}
