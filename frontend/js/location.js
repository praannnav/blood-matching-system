export const locationHelper = {
  getCurrentCoordinates() {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        return reject(new Error('Geolocation is not supported by your browser'));
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: Math.round(pos.coords.latitude * 10000) / 10000,
            longitude: Math.round(pos.coords.longitude * 10000) / 10000,
          });
        },
        (err) => {
          console.warn('Geolocation error:', err.message);
          // Default fallback to Bengaluru coordinates
          resolve({
            latitude: 12.9716,
            longitude: 77.5946,
            isFallback: true,
          });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  },
};
