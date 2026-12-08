/* Google Maps links (search and directions); no API key needed. */
export const gq = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const gd = (o: string, d: string, mode: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(o)}&destination=${encodeURIComponent(d)}&travelmode=${mode}`;
