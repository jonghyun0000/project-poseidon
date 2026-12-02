// USNO Astronomical Applications Department, Computing Approximate Solar Coordinates.
// https://aa.usno.navy.mil/faq/sun_approx — apparent geocentric RA/declination.
// The view uses a geometric horizon (no refraction), UTC and east-positive longitude.
export function solarPosition(utcMs:number, latitudeDeg:number, longitudeDeg:number) {
  if (!Number.isFinite(utcMs) || !Number.isFinite(latitudeDeg) || Math.abs(latitudeDeg)>90 || !Number.isFinite(longitudeDeg)) {
    throw new RangeError('Invalid UTC or geographic coordinates for solar lighting');
  }
  const rad=Math.PI/180;
  const days=utcMs/86400000-10957.5; // J2000.0 = 2000-01-01 12:00 UTC
  const anomaly=((357.529+.98560028*days)%360)*rad;
  const meanLongitude=(280.459+.98564736*days)%360;
  const ecliptic=(meanLongitude+1.915*Math.sin(anomaly)+.020*Math.sin(2*anomaly))*rad;
  const tilt=(23.439-.00000036*days)*rad;
  const ra=Math.atan2(Math.cos(tilt)*Math.sin(ecliptic),Math.cos(ecliptic))/rad;
  const declination=Math.asin(Math.sin(tilt)*Math.sin(ecliptic));
  const utcDay=((utcMs%86400000)+86400000)%86400000;
  const hourAngle=(utcDay/240000-180+longitudeDeg+meanLongitude-ra)*rad;
  const lat=latitudeDeg*rad, cosDec=Math.cos(declination);
  const east=-cosDec*Math.sin(hourAngle);
  const north=Math.cos(lat)*Math.sin(declination)-Math.sin(lat)*cosDec*Math.cos(hourAngle);
  const up=Math.sin(lat)*Math.sin(declination)+Math.cos(lat)*cosDec*Math.cos(hourAngle);
  return {
    azimuthDeg:(Math.atan2(east,north)/rad+360)%360,
    elevationDeg:Math.atan2(up,Math.hypot(east,north))/rad,
    direction:[-east,up,north] as [number,number,number],
  };
}
