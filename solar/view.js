/* Solar Home living view: the terrace and the sea over Beirut, lit for the real hour and weather.
   Usage: SolarView({ canvas, base, motion, maxWidth, fps, now, onReady, onFail, onPerf }) → api { setWeather, info, stop, frame } */
window.SolarView = function (OPT) {
'use strict';
const Q = new URLSearchParams(location.search);
const canvas = OPT.canvas;
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: !!OPT.keepBuffer, powerPreference: 'high-performance' });
if (!gl) throw new Error('WebGL2 is not available');
const BASE = OPT.base || 'img/view/';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const D2R = Math.PI / 180;

// ── The photograph's own geometry (measured from the levelled photo; metres, x east, y north, z up, camera at the origin) ──
const GEO = { head: 298.36 * D2R, pitch: 2.391 * D2R, fx: 1973.3 / 2576, fy: 1973.3 / 1932, horizon: 0.55192, terrain: 3.2 };
const SKYLINE = [0.449,0.451,0.454,0.452,0.453,0.454,0.453,0.454,0.451,0.453,0.454,0.454,0.452,0.453,0.451,0.451,0.449,0.449,0.448,0.449,0.452,0.454,0.454,0.455,0.457,0.458,0.458,0.458,0.458,0.459,0.459,0.460,0.461,0.462,0.462,0.465,0.465,0.466,0.466,0.466,0.466,0.467,0.467,0.470,0.471,0.471,0.471,0.469,0.466,0.464,0.464,0.463,0.464,0.465,0.466,0.467,0.469,0.473,0.475,0.493,0.492,0.491,0.489,0.489,0.489,0.483,0.483,0.483,0.482,0.482,0.482,0.482,0.482,0.480,0.482,0.488,0.490,0.489,0.486,0.485,0.482,0.464,0.464,0.478,0.451,0.451,0.465,0.474,0.472,0.471,0.470,0.437,0.437,0.473,0.475,0.479,0.468,0.468,0.467,0.467,0.467,0.468,0.468,0.469,0.477,0.477,0.480,0.477,0.474,0.475,0.476,0.480,0.487,0.488,0.488,0.488,0.540,0.542,0.544,0.545,0.542,0.546,0.547,0.547,0.547,0.546,0.546,0.545,0.544,0.551,0.552,0.552,0.552,0.541,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.551,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552,0.552];
const LAT = 33.8414, LON = 35.5509;

// ── GL plumbing ──
function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); return s; }
function texFrom(img, unit, { srgb = false, repeat = false, mips = true } = {}) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  return t;
}

const VERT = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2( float( ( gl_VertexID << 1 ) & 2 ), float( gl_VertexID & 2 ) ); vUv = vec2( p.x, 1.0 - p.y ); gl_Position = vec4( p * 2.0 - 1.0, 0.0, 1.0 ); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uPlate, uSky, uZones, uFg, uFg2, uLightMap, uNight, uNoise, uClouds;
uniform mat3 uCamInv; uniform vec2 uDrift;
uniform vec4 uCrop; uniform vec2 uRes; uniform float uTime;
uniform mat3 uCam; uniform vec2 uFoc;
uniform vec3 uSun, uSunCol, uGlowCol, uMoon, uMoonL;
uniform vec2 uSunUV, uMoonUV;
uniform float uSunDisc, uSunDirect, uSeaSun, uGlow, uMoonI, uLST, uStars;
uniform vec3 uZen, uHor, uTwi, uBelt, uEarthSh, uPol, uCloudLit, uCloudDark, uCloudHor;
uniform float uCover, uCSoft, uSilver, uCScale, uCDark, uEarthAmt;
uniform vec3 uHouse;
uniform vec2 uWind;
uniform vec3 uAmb, uAmbCity, uHaze, uSea, uLamp, uFogCol, uTint;
uniform float uDbg;
uniform float uExpo, uHazeAmt, uFog, uLights, uCityL, uSat, uCon, uVig, uGrain, uRain, uWet, uSway, uTwinkle, uBirds, uPlane, uMast, uSunK, uCityK;

const float HC = 1.6, HD = 0.432, XE = -6.466, YN = 3.882, HP = 0.817, HZ = 0.55192;
const vec2 NFAC = vec2( 0.880, -0.475 );            // city and neighbour facades face back towards the camera (ESE)
const float LAT = 0.590646;                          // 33.84° in radians

float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float h31( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
vec3 rayDir( vec2 q ) { return normalize( uCam * vec3( ( q.x - 0.5 ) / uFoc.x, 1.0, ( 0.5 - q.y ) / uFoc.y ) ); }

// ── clouds: the photographed sky itself, drifting with the wind on a layer seen in perspective ──
const float PERIOD = 36.0;
vec2 planeToUV( vec2 P ) {
  vec3 c = uCamInv * normalize( vec3( P, 1.0 ) );
  return vec2( 0.5 + uFoc.x * c.x / c.y, 0.5 - uFoc.y * c.z / c.y );
}
vec4 clouds( vec3 dir, vec2 q ) {
  if ( uCover < 0.004 ) return vec4( 0.0 );
  vec3 cm;
  if ( dir.z > 0.004 ) {
    vec2 P = dir.xy / dir.z;
    float ph = uTime / PERIOD + texture( uNoise, q * 0.6 + 0.2 ).a * 0.9;          // neighbouring patches renew at different moments
    float f1 = fract( ph ), f2 = fract( ph + 0.5 ), w1 = 1.0 - abs( 2.0 * f1 - 1.0 );
    vec3 c1 = texture( uClouds, planeToUV( P - uDrift * ( f1 - 0.5 ) * PERIOD ) ).rgb;
    vec3 c2 = texture( uClouds, planeToUV( P - uDrift * ( f2 - 0.5 ) * PERIOD ) ).rgb;
    cm = c1 * w1 + c2 * ( 1.0 - w1 );
  } else cm = texture( uClouds, q ).rgb;
  float A = cm.r, S = cm.g, Ab = cm.b;
  // as much cloud as the weather says: thin it out (keep only the thickest parts) or thicken it into a grey layer
  float th = clamp( ( 0.72 - uCover ) * 1.15, 0.0, 0.9 );
  float a = clamp( ( A - th ) / ( 1.0 - th ), 0.0, 1.0 ) * smoothstep( 0.0, 0.12, uCover );
  float ov = smoothstep( 0.74, 1.0, uCover );
  a = mix( a, 0.86 + 0.14 * Ab, ov );
  S = mix( S, 0.45 + 0.3 * S, ov );
  vec3 col = mix( uCloudDark, uCloudLit, pow( S, 0.9 ) );
  float cs = max( dot( dir, uSun ), 0.0 );
  col += uGlowCol * uSilver * ( pow( cs, 8.0 ) * 1.2 + pow( cs, 40.0 ) * 2.0 ) * ( 1.0 - a * 0.7 ) * ( 1.0 - ov );        // bright edges round the sun
  float fade = smoothstep( 0.0, 0.05, dir.z );
  col = mix( mix( uCloudHor, col, 0.5 ), col, fade );
  return vec4( col, a );
}

// ── the sky dome ──
vec3 skyCol( vec3 d, vec2 q ) {
  float el = d.z;
  float t = pow( 1.0 - clamp( el / 0.62, 0.0, 1.0 ), 2.6 );
  vec3 col = mix( uZen, uHor, t );
  float cs = dot( d, uSun );
  float cp = max( cs, 0.0 );
  col += uGlowCol * uGlow * ( pow( cp, 220.0 ) * 1.2 + pow( cp, 20.0 ) * 0.42 + pow( cp, 4.0 ) * 0.2 + pow( cp, 1.5 ) * 0.14 * t ) * ( 0.55 + 0.75 * t );
  vec2 dh = normalize( d.xy + 1e-5 ), sh = normalize( uSun.xy + 1e-5 );
  float az = dot( dh, sh );
  col += uTwi * smoothstep( -0.35, 1.0, az ) * exp( - max( el, 0.0 ) * 9.0 );                             // warm band under the sun
  col += uBelt * smoothstep( 0.3, -0.8, az ) * exp( - pow( ( el - 0.1 ) / 0.075, 2.0 ) );                  // pink belt opposite the sun at twilight
  col = mix( col, uEarthSh, smoothstep( 0.3, -0.8, az ) * smoothstep( 0.07, 0.0, el ) * uEarthAmt );
  col += uPol * exp( - max( el, 0.0 ) * 11.0 ) * ( 0.5 + 0.5 * smoothstep( 0.45, 1.0, q.x ) );           // the city's glow over the horizon at night
  // stars, fixed to the turning sky
  if ( uStars > 0.001 && el > 0.0 ) {
    float sd = d.x * sin( LAT ) * 0.0 + d.y * cos( LAT ) + d.z * sin( LAT );                                 // towards the celestial pole
    vec3 e = vec3( d.x, - d.y * sin( LAT ) + d.z * cos( LAT ), sd );
    float ca = cos( uLST ), sa = sin( uLST );
    e.xy = mat2( ca, - sa, sa, ca ) * e.xy;
    vec3 g = e * 260.0; vec3 ig = floor( g ), fg = fract( g ); float s = h31( ig );
    if ( s > 0.979 ) {
      vec3 c3 = vec3( h31( ig + 3.1 ), h31( ig + 7.7 ), h31( ig + 1.3 ) ) * 0.6 + 0.2;
      float r = length( ( fg - c3 ) );
      float tw = 0.65 + 0.35 * sin( uTime * ( 1.3 + s * 40.0 ) + s * 90.0 );
      float mag = pow( ( s - 0.979 ) / 0.021, 3.0 );
      col += mix( vec3( 1.0, 0.86, 0.72 ), vec3( 0.78, 0.86, 1.0 ), h31( ig + 5.0 ) ) * smoothstep( 0.2, 0.0, r ) * ( 0.6 + 5.0 * mag ) * tw * uStars * smoothstep( 0.0, 0.12, el );
    }
  }
  // moon, with its real phase
  if ( uMoonI > 0.001 ) {
    float rm = acos( clamp( dot( d, uMoon ), -1.0, 1.0 ) );
    float R = 0.0062;
    if ( rm < R * 1.05 ) {
      vec3 ax = normalize( cross( uMoon, vec3( 0.0, 0.0, 1.0 ) ) ), ay = cross( ax, uMoon );
      vec2 pd = vec2( dot( d - uMoon, ax ), dot( d - uMoon, ay ) ) / R;
      float z = sqrt( max( 1.0 - dot( pd, pd ), 0.0 ) );
      vec3 n = vec3( pd, z );
      float lit = smoothstep( -0.04, 0.06, dot( n, uMoonL ) );
      float maria = 0.78 + 0.22 * texture( uNoise, pd * 0.3 + 0.5 ).r;
      float disc = smoothstep( 1.02, 0.96, length( pd ) );
      col = mix( col, col * 0.35 + vec3( 0.03, 0.035, 0.05 ), disc * 0.6 * uMoonI );
      col += vec3( 1.0, 0.97, 0.9 ) * disc * ( lit * maria * 3.2 + 0.035 ) * uMoonI;
    }
    col += vec3( 0.75, 0.82, 1.0 ) * uMoonI * ( exp( - rm * rm / 0.0009 ) * 0.25 + exp( - rm / 0.15 ) * 0.07 );
  }
  // sun disc
  if ( uSunDisc > 0.001 ) {
    float r = acos( clamp( cs, -1.0, 1.0 ) );
    col += uGlowCol * uSunDisc * ( smoothstep( 0.0052, 0.0040, r ) * 30.0 + exp( - r * r / 0.00008 ) * 6.0 );
  }
  vec4 cl = clouds( d, q );
  col = mix( col, cl.rgb, cl.a );
  return col;
}

// ── sun shadows on the terrace floor and deck ──
float chord( vec3 o, vec3 s, vec3 a, vec3 b ) { vec3 inv = 1.0 / s, t0 = ( a - o ) * inv, t1 = ( b - o ) * inv, lo = min( t0, t1 ), hi = max( t0, t1 );
  return min( min( hi.x, hi.y ), hi.z ) - max( max( lo.x, lo.y ), max( lo.z, 0.0 ) ); }
float boxS( vec3 o, vec3 s, vec3 a, vec3 b, float soft ) { return smoothstep( 0.0, soft, chord( o, s, a, b ) ); }
float sunLit( vec3 P, float onDeck ) {
  P.y = min( P.y, YN - 0.03 ); if ( onDeck < 0.5 ) P.x = max( P.x, XE + 0.03 );
  vec3 s = uSun; s.xy += vec2( 1e-4 ) * step( abs( s.xy ), vec2( 1e-4 ) ); s.z = max( s.z, 0.012 );
  float lit = 1.0;
  if ( onDeck < 0.5 ) lit *= 1.0 - boxS( P, s, vec3( -30.0, -12.0, -1.0 ), vec3( XE, YN, HD ), 0.05 );    // the raised deck
  lit *= 1.0 - boxS( P, s, vec3( -30.0, YN, -1.0 ), vec3( 8.0, YN + 0.25, HP ), 0.06 );                   // north parapet
  lit *= 1.0 - 0.35 * boxS( P, s, vec3( -30.0, YN, HP ), vec3( 8.0, YN + 0.05, HP + 1.0 ), 0.06 );        // its glass
  lit *= 1.0 - boxS( P, s, vec3( -8.3, 0.21, HD ), vec3( -7.5, 1.05, HD + 0.72 ), 0.05 );                 // armchair
  lit *= 1.0 - boxS( P, s, vec3( -9.3, -3.2, HD ), vec3( -8.35, 0.12, HD + 0.75 ), 0.05 );                // sofa
  lit *= 1.0 - boxS( P, s, vec3( -7.8, -1.7, HD ), vec3( -6.98, -0.17, HD + 0.38 ), 0.04 );               // marble table
  lit *= 1.0 - boxS( P, s, vec3( -6.40, 2.61, 0.0 ), vec3( -6.28, 2.73, 0.42 ), 0.02 );                   // bollard
  return lit;
}

vec2 sway( vec2 q ) {
  float gust = 0.35 + 0.65 * smoothstep( 0.3, 0.7, texture( uNoise, q * vec2( 0.9, 1.4 ) + vec2( uTime * 0.021, uTime * 0.006 ) ).r );
  vec2 big = vec2( texture( uNoise, q * vec2( 3.0, 2.4 ) + vec2( uTime * 0.05, 0.0 ) ).a, texture( uNoise, q * vec2( 3.0, 2.4 ) + vec2( 0.4, uTime * 0.04 ) ).r ) - 0.5;
  vec2 fine = vec2( texture( uNoise, q * vec2( 18.0, 12.0 ) + vec2( uTime * 0.3, uTime * 0.1 ) ).b, texture( uNoise, q * vec2( 18.0, 12.0 ) + vec2( - uTime * 0.2, uTime * 0.25 ) ).b ) - 0.5;
  return ( big * vec2( 0.0022, 0.0012 ) + fine * 0.0011 ) * gust * uSway;
}

vec3 seaCol( vec3 d, vec2 q ) {
  vec3 r = vec3( d.xy, abs( d.z ) );
  vec3 refl = mix( uHor, uZen, 0.18 );
  vec3 c = mix( uSea, refl * 0.9, 0.6 );
  float pl = smoothstep( 0.0, 1.0, q.x );
  vec2 wq = vec2( q.x * 22.0, q.y * 140.0 );
  float n = texture( uNoise, wq + vec2( uTime * 0.012, uTime * 0.02 ) ).b - 0.5;
  float n2 = texture( uNoise, wq * 2.3 - vec2( uTime * 0.017, uTime * 0.031 ) ).g - 0.5;
  vec3 rr = normalize( r + vec3( n * 0.06, n2 * 0.03, 0.0 ) );
  float sheen = pow( max( dot( r, uSun ), 0.0 ), 22.0 );
  float spark = pow( max( dot( rr, uSun ), 0.0 ), 260.0 );
  c += uGlowCol * uSeaSun * ( sheen * 1.2 + spark * 22.0 );
  if ( uMoonI > 0.001 ) c += vec3( 0.7, 0.78, 0.95 ) * uMoonI * ( pow( max( dot( r, uMoon ), 0.0 ), 30.0 ) * 0.4 + pow( max( dot( rr, uMoon ), 0.0 ), 300.0 ) * 6.0 );
  return c;
}

float birds( vec2 uv, float t ) {
  float acc = 0.0;
  for ( int i = 0; i < 3; i ++ ) {
    float fi = float( i ), period = 46.0 + fi * 13.0, ph = fract( ( t + fi * 17.3 ) / period );
    vec2 c = vec2( mix( -0.1, 1.1, ph ) + fi * 0.015, 0.30 + 0.06 * fi + 0.025 * sin( ph * 7.0 + fi * 2.0 ) );
    vec2 dd = ( uv - c ) * vec2( 1.333, 1.0 ) / ( 0.0062 - fi * 0.0007 );
    float flap = sin( t * ( 6.0 + fi ) + fi * 1.7 ) * 0.55;
    float wing = abs( dd.y + abs( dd.x ) * flap - 0.12 * ( 1.0 - dd.x * dd.x ) );
    acc += smoothstep( 0.2, 0.05, wing ) * smoothstep( 1.0, 0.75, abs( dd.x ) );
  }
  return clamp( acc, 0.0, 1.0 );
}

vec3 ground( vec2 q, vec3 d ) {
  vec3 Z = texture( uZones, q ).rgb, F = texture( uFg, q ).rgb, F2 = texture( uFg2, q ).rgb, Lt = texture( uLightMap, q ).rgb;
  vec2 qs = q;
  if ( uSway > 0.001 && Z.b > 0.02 ) qs += sway( q ) * Z.b;
  vec3 alb = texture( uPlate, qs ).rgb;
  float terr = clamp( F.r + F.g + F.b + F2.r + F2.g + F2.b, 0.0, 1.0 );
  vec3 s = uSun;
  float lTop = max( s.z, 0.0 ), lWall = max( - s.y, 0.0 ) * 0.9 + 0.1 * max( s.z, 0.0 ), lRis = max( s.x, 0.0 ), lFac = max( dot( s.xy, NFAC ), 0.0 );
  float shTop = 1.0;
  if ( uSunDirect > 0.001 && F.g + F.b > 0.01 ) {
    float onDeck = step( F.g, F.b );
    vec3 P = vec3( 0.0, 0.0, HC ) + d * ( ( mix( 0.0, HD, onDeck ) - HC ) / min( d.z, -1e-3 ) );
    shTop = sunLit( P, onDeck );
  }
  float lam = ( F.g + F.b ) * lTop * shTop + F.r * lWall + F2.r * lRis + F2.g * ( 0.45 * lTop + 0.55 * lFac ) + F2.b * lRis;
  vec3 direct = uSunCol * uSunDirect;
  vec3 cT = alb * ( uAmb + direct * lam * uSunK );
  vec3 cC = alb * ( uAmbCity + direct * lFac * uCityK );
  cC *= mix( vec3( 1.0 ), vec3( 1.06, 1.16, 1.1 ), Z.b * clamp( lum( uAmbCity ) * 1.6, 0.0, 1.0 ) );
  vec3 c = mix( cC, cT, terr );
  c += alb * uHouse * ( F.g * ( 0.35 + 0.9 * smoothstep( 0.75, 1.0, q.y ) ) + F.b * 0.55 + F2.r * 0.75 + F2.g * 0.8 + F.r * 0.3 * smoothstep( 0.6, 1.0, q.x ) );
  // distance haze, brighter towards the sun
  float cs = max( dot( d, uSun ), 0.0 );
  vec3 hz = uHaze + uGlowCol * uGlow * ( pow( cs, 6.0 ) * 0.5 + pow( cs, 30.0 ) * 0.6 );
  c = mix( c, hz, clamp( uHazeAmt * ( Z.g * 1.0 + 0.18 * ( 1.0 - terr ) * ( 1.0 - Z.g ) ), 0.0, 1.0 ) );
  // the sea
  if ( Z.r > 0.002 ) c = mix( c, seaCol( d, q ), Z.r );
  // night: the city, the neighbour's windows, the terrace's own lamps
  if ( uCityL > 0.001 ) {
    vec2 cell = floor( q * vec2( 512.0, 384.0 ) );
    float th = h21( cell ), on = smoothstep( th, th + 0.15, uCityL * 1.15 );
    float tw = 1.0 - uTwinkle * 0.5 * ( 0.5 + 0.5 * sin( uTime * ( 1.7 + 6.0 * th ) + th * 60.0 ) ) * step( 0.6, th );
    c += texture( uNight, q ).rgb * 2.0 * on * mix( 0.6, 1.0, uCityL ) * tw;
  }
  if ( uLights > 0.001 ) {
    vec3 a2 = min( alb * 2.6, vec3( 1.0 ) );
    c += uLamp * ( Lt.r * ( a2 * 1.6 + 0.04 ) + Lt.g * 5.0 ) * uLights + vec3( 1.0, 0.68, 0.36 ) * Lt.b * ( 0.12 + 0.55 * lum( alb ) ) * ( 0.6 + 0.8 * h21( floor( q * vec2( 300.0, 160.0 ) ) ) ) * smoothstep( 0.35, 0.95, uLights );
  }
  if ( uMast > 0.001 ) {
    vec2 m = ( q - vec2( 0.3579, 0.4362 ) ) * vec2( 1.333, 1.0 );
    float blink = smoothstep( 0.2, 0.0, abs( fract( uTime / 2.4 ) - 0.15 ) );
    c += vec3( 1.0, 0.08, 0.03 ) * ( exp( - dot( m, m ) / 0.0000035 ) * 6.0 + exp( - dot( m, m ) / 0.00006 ) * 0.4 ) * blink * uMast;
  }
  c = mix( c, uFogCol, clamp( uFog * ( Z.g + 0.55 * ( 1.0 - terr ) * ( 1.0 - Z.g ) + 0.1 * terr ), 0.0, 1.0 ) );
  return c;
}

vec3 scene( vec2 q ) {
  vec3 d = rayDir( q );
  float a = texture( uSky, q ).r;
  vec3 c = vec3( 0.0 );
  if ( a < 0.998 ) c = ground( q, d );
  if ( a > 0.002 ) {
    vec3 s = skyCol( d, q );
    if ( uBirds > 0.001 ) s = mix( s, s * 0.25, birds( q, uTime ) * uBirds );
    if ( uPlane > 0.001 ) {
      float ph = fract( uTime / 150.0 );
      vec2 pp = vec2( mix( 1.08, -0.1, ph / 0.55 ), HZ - 0.035 + ph * 0.02 );
      vec2 m = ( q - pp ) * vec2( 1.333, 1.0 );
      float on = step( ph, 0.55 );
      float strobe = step( 0.92, fract( uTime * 0.9 ) );
      s += vec3( 1.0, 0.96, 0.9 ) * ( exp( - dot( m, m ) / 0.0000016 ) * 3.0 + exp( - dot( m, m ) / 0.00003 ) * 0.25 ) * on * uPlane;
      vec2 m2 = m + vec2( 0.004, 0.0 );
      s += vec3( 1.0, 1.0, 1.0 ) * exp( - dot( m2, m2 ) / 0.0000009 ) * 5.0 * strobe * on * uPlane;
    }
    s = mix( s, uFogCol, uFog * 0.75 * smoothstep( 0.35, 0.0, d.z ) );
    c = mix( c, s, a );
  }
  return c;
}

float reflBase( float x ) {
  return x < 0.51 ? mix( 0.846, 0.764, x / 0.51 ) : mix( 0.750, 0.994, ( x - 0.51 ) / 0.49 );
}
float rain( vec2 uv, float t ) {
  float acc = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    float fi = float( i );
    vec2 p = uv * vec2( 70.0 + fi * 46.0, 3.0 + fi * 1.3 );
    p.x += uv.y * ( 7.0 + fi * 3.0 ); p.y -= t * ( 7.0 + fi * 3.5 ) + fi * 3.7;
    vec2 ip = floor( p ); float r = h21( ip + fi * 17.0 ), fy = fract( p.y );
    float x = fract( p.x ) - 0.5 + ( r - 0.5 ) * 0.5;
    acc += smoothstep( 0.05, 0.0, abs( x ) ) * step( 0.62, r ) * smoothstep( 0.0, 0.3, fy ) * smoothstep( 1.0, 0.5, fy ) * ( 0.55 - fi * 0.1 );
  }
  return acc;
}
vec3 aces( vec3 x ) { return clamp( ( x * ( 2.51 * x + 0.03 ) ) / ( x * ( 2.43 * x + 0.59 ) + 0.14 ), 0.0, 1.0 ); }

void main() {
  vec2 q = uCrop.xy + vUv * uCrop.zw;
  vec3 c = scene( q );
  if ( uDbg > 0.5 ) { vec3 F = texture( uFg, q ).rgb; float onDeck = step( F.g, F.b ); vec3 d = rayDir( q ); vec3 P = vec3( 0.0, 0.0, HC ) + d * ( ( mix( 0.0, HD, onDeck ) - HC ) / min( d.z, -1e-3 ) ); float sl = sunLit( P, onDeck ); if ( F.g + F.b > 0.5 ) c = vec3( sl, sl * 0.8, 0.2 ) * 0.6; }
  if ( uWet > 0.001 ) {
    float fl = texture( uFg, q ).g;
    if ( fl > 0.01 ) {
      float yb = reflBase( q.x ), dy = q.y - yb;
      if ( dy > 0.0 ) {
        vec2 rip = ( vec2( texture( uNoise, q * vec2( 9.0, 30.0 ) + uTime * 0.05 ).b, texture( uNoise, q * vec2( 7.0, 24.0 ) - uTime * 0.04 ).g ) - 0.5 ) * vec2( 0.006, 0.01 );
        vec3 refl = scene( clamp( vec2( q.x, yb - dy * 1.08 ) + rip, 0.0, 1.0 ) );
        float puddle = smoothstep( 0.38, 0.62, texture( uNoise, q * vec2( 2.2, 5.0 ) + 0.3 ).r );
        float fres = 0.18 + 0.5 * smoothstep( 1.0, 0.7, q.y );
        c = mix( c * mix( 1.0, 0.72, uWet ), refl, fl * uWet * fres * ( 0.5 + 0.5 * puddle ) );
      }
    }
  }
  if ( uRain > 0.001 ) c += vec3( 0.7, 0.76, 0.84 ) * rain( vUv, uTime ) * 0.06 * uRain;
  c *= uExpo;
  c = aces( c );
  float l = lum( c );
  c = mix( vec3( l ), c, uSat );
  c = clamp( ( c - 0.5 ) * uCon + 0.5, 0.0, 1.0 ) * uTint;
  vec2 vq = ( vUv - 0.5 ) * vec2( 1.0, 0.85 );
  c *= 1.0 - uVig * smoothstep( 0.35, 0.9, length( vq ) );
  c = clamp( c, 0.0, 1.0 );
  c = mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  c += ( h21( vUv * uRes + fract( uTime ) * 91.7 ) - 0.5 ) * uGrain;
  outColor = vec4( c, 1.0 );
}`;

const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const UL = {};
for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(prog, i); UL[u.name] = { loc: gl.getUniformLocation(prog, u.name), type: u.type }; }
function U(name, v) {
  const u = UL[name]; if (!u) return;
  if (u.type === gl.FLOAT) gl.uniform1f(u.loc, v);
  else if (u.type === gl.FLOAT_VEC2) gl.uniform2f(u.loc, v[0], v[1]);
  else if (u.type === gl.FLOAT_VEC3) gl.uniform3f(u.loc, v[0], v[1], v[2]);
  else if (u.type === gl.FLOAT_VEC4) gl.uniform4f(u.loc, v[0], v[1], v[2], v[3]);
  else if (u.type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(u.loc, false, v);
}

// ── camera: plate uv ⇄ world directions ──
const ch = Math.cos(GEO.head), sh = Math.sin(GEO.head), cp = Math.cos(GEO.pitch), sp = Math.sin(GEO.pitch);
const RT = [ch, -sh, 0], FW = [sh * cp, ch * cp, sp], UP = [-sh * sp, -ch * sp, cp];
U('uCam', [RT[0], RT[1], RT[2], FW[0], FW[1], FW[2], UP[0], UP[1], UP[2]]);
U('uFoc', [GEO.fx, GEO.fy]);
U('uCamInv', [RT[0], FW[0], UP[0], RT[1], FW[1], UP[1], RT[2], FW[2], UP[2]]);
function dirOf(az, el) { const a = az * D2R, e = el * D2R; return [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)]; }
function toUV(d) {
  const xc = d[0] * RT[0] + d[1] * RT[1] + d[2] * RT[2], yc = d[0] * FW[0] + d[1] * FW[1] + d[2] * FW[2], zc = d[0] * UP[0] + d[1] * UP[1] + d[2] * UP[2];
  return { u: 0.5 + GEO.fx * xc / yc, v: 0.5 - GEO.fy * zc / yc, front: yc > 0.05 };
}

// ── sun, moon, sidereal time (after suncalc / NOAA) ──
const rad = D2R, J1970 = 2440588, J2000 = 2451545, e0 = rad * 23.4397;
const toDays = d => d.getTime() / 86400000 - 0.5 + J1970 - J2000;
const raOf = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e0) - Math.tan(b) * Math.sin(e0), Math.cos(l));
const decOf = (l, b) => Math.asin(Math.sin(b) * Math.cos(e0) + Math.cos(b) * Math.sin(e0) * Math.sin(l));
const sidereal = (d, lw) => rad * (280.16 + 360.9856235 * d) - lw;
function sunCoords(d) { const M = rad * (357.5291 + 0.98560028 * d), C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)), L = M + C + rad * 102.9372 + Math.PI; return { dec: decOf(L, 0), ra: raOf(L, 0) }; }
function moonCoords(d) { const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d), l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F); return { ra: raOf(l, b), dec: decOf(l, b), dist: 385001 - 20905 * Math.cos(M) }; }
function refract(h) { if (h < -0.08) h = -0.08; return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179)); }
function horiz(c, d) { const lw = rad * -LON, phi = rad * LAT, H = sidereal(d, lw) - c.ra;
  let h = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi));
  h += refract(h); return { az: (az / rad + 180 + 360) % 360, el: h / rad }; }
function sky(date) {
  const d = toDays(date), sc = sunCoords(d), mc = moonCoords(d);
  const sun = horiz(sc, d), moon = horiz(mc, d);
  const sdist = 149598000, phi = Math.acos(Math.sin(sc.dec) * Math.sin(mc.dec) + Math.cos(sc.dec) * Math.cos(mc.dec) * Math.cos(sc.ra - mc.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), mc.dist - sdist * Math.cos(phi));
  return { sun, moon, inc, frac: (1 + Math.cos(inc)) / 2, lst: sidereal(d, rad * -LON) };
}
function skylineAt(u) { if (u < 0 || u > 1) return null; const i = clamp(Math.floor(u * SKYLINE.length), 0, SKYLINE.length - 1); return SKYLINE[i]; }

// ── looks, keyed to the sun's height (separately for morning and evening) ──
const LOOK0 = {
  expo: 1.0, sat: 1.06, con: 1.05, tint: [1, 1, 1], vig: 0.16, grain: 0.010,
  zen: [0.11, 0.28, 0.72], hor: [0.58, 0.72, 0.9], glowCol: [1.0, 0.92, 0.78], glow: 0.55, twi: [0, 0, 0], belt: [0, 0, 0], earthSh: [0, 0, 0], pol: [0, 0, 0],
  cloudLit: [1.0, 1.0, 1.0], cloudDark: [0.46, 0.53, 0.66], cloudHor: [0.72, 0.78, 0.88], silver: 0.6, cDark: 1.0, cSoft: 0.16,
  amb: [0.62, 0.64, 0.7], ambCity: [0.6, 0.62, 0.68], sunK: 1.0, cityK: 0.38,
  haze: [0.66, 0.74, 0.86], hazeAmt: 0.3, sea: [0.1, 0.2, 0.34], lamp: [1.0, 0.62, 0.3], earthAmt: 0, house: [0, 0, 0],
  lights: 0, cityL: 0, stars: 0, fogCol: [0.72, 0.75, 0.8],
};
const NIGHT = { expo: 1.05, zen: [0.007, 0.013, 0.04], hor: [0.025, 0.038, 0.085], glow: 0, pol: [0.1, 0.055, 0.025], cloudLit: [0.09, 0.09, 0.13], cloudDark: [0.016, 0.02, 0.04], cloudHor: [0.07, 0.055, 0.06], silver: 0,
  amb: [0.13, 0.15, 0.26], ambCity: [0.03, 0.036, 0.07], house: [0.11, 0.075, 0.04], haze: [0.035, 0.04, 0.07], hazeAmt: 0.3, sea: [0.012, 0.02, 0.045], lights: 1, cityL: 1, stars: 1, sat: 1.06, vig: 0.26 };
const AM = [
  [-90, NIGHT],
  [-12, Object.assign({}, NIGHT, { zen: [0.012, 0.024, 0.075], hor: [0.055, 0.065, 0.13], glow: 0.05, glowCol: [0.6, 0.5, 0.7], amb: [0.16, 0.18, 0.3], stars: 0.75 })],
  [-6, { zen: [0.045, 0.09, 0.26], hor: [0.24, 0.24, 0.38], glowCol: [1.0, 0.6, 0.5], glow: 0.1, belt: [0.14, 0.06, 0.09], earthSh: [0.13, 0.15, 0.27], earthAmt: 0.7, pol: [0.04, 0.025, 0.012],
    cloudLit: [0.34, 0.3, 0.42], cloudDark: [0.08, 0.09, 0.17], cloudHor: [0.22, 0.2, 0.28], silver: 0, amb: [0.42, 0.43, 0.6], ambCity: [0.13, 0.14, 0.24], house: [0.08, 0.055, 0.03], haze: [0.18, 0.18, 0.28], sea: [0.05, 0.07, 0.15], lights: 0.9, cityL: 0.85, stars: 0.2, vig: 0.22 }],
  [-1.5, { zen: [0.1, 0.21, 0.5], hor: [0.66, 0.55, 0.62], glowCol: [1.0, 0.62, 0.42], glow: 0.25, belt: [0.34, 0.14, 0.18], earthSh: [0.3, 0.32, 0.5], earthAmt: 0.55,
    cloudLit: [1.0, 0.66, 0.68], cloudDark: [0.27, 0.27, 0.42], cloudHor: [0.58, 0.48, 0.55], silver: 0.1, amb: [0.62, 0.58, 0.72], ambCity: [0.32, 0.3, 0.4], house: [0.02, 0.014, 0.007], haze: [0.5, 0.44, 0.52], sea: [0.1, 0.12, 0.25], lights: 0.45, cityL: 0.2, vig: 0.2 }],
  [3, { zen: [0.14, 0.31, 0.7], hor: [0.86, 0.75, 0.7], glowCol: [1.0, 0.7, 0.45], glow: 0.35, belt: [0.12, 0.05, 0.06], cloudLit: [1.0, 0.82, 0.7], cloudDark: [0.42, 0.42, 0.57], cloudHor: [0.74, 0.66, 0.68],
    amb: [0.62, 0.58, 0.64], ambCity: [0.52, 0.48, 0.5], cityK: 0.6, haze: [0.72, 0.62, 0.62], sea: [0.12, 0.17, 0.3], lights: 0.1, cityL: 0.04 }],
  [12, { zen: [0.11, 0.3, 0.76], hor: [0.66, 0.77, 0.92], cloudLit: [1.0, 0.96, 0.9], amb: [0.62, 0.63, 0.68], cityK: 0.45, haze: [0.68, 0.74, 0.86], hazeAmt: 0.26 }],
  [35, { zen: [0.08, 0.25, 0.74], hor: [0.54, 0.7, 0.92], amb: [0.64, 0.66, 0.72], expo: 0.92, haze: [0.64, 0.72, 0.87], hazeAmt: 0.27, sat: 1.08 }],
];
const PM = [
  [-90, NIGHT],
  [-12, AM[1][1]],
  [-6, { zen: [0.04, 0.075, 0.24], hor: [0.46, 0.25, 0.22], glowCol: [1.0, 0.42, 0.22], glow: 0.32, twi: [0.32, 0.11, 0.035], pol: [0.04, 0.025, 0.012],
    cloudLit: [0.48, 0.22, 0.24], cloudDark: [0.07, 0.065, 0.14], cloudHor: [0.34, 0.17, 0.17], silver: 0.15, amb: [0.4, 0.38, 0.56], ambCity: [0.11, 0.11, 0.2], house: [0.09, 0.06, 0.035], haze: [0.22, 0.15, 0.2], sea: [0.045, 0.055, 0.13], lights: 1, cityL: 0.85, stars: 0.2, vig: 0.22 }],
  [-1.5, { zen: [0.08, 0.15, 0.42], hor: [1.0, 0.46, 0.26], glowCol: [1.0, 0.48, 0.22], glow: 0.85, twi: [0.6, 0.22, 0.06],
    cloudLit: [1.0, 0.46, 0.36], cloudDark: [0.22, 0.15, 0.27], cloudHor: [0.8, 0.4, 0.3], silver: 0.7, amb: [0.58, 0.5, 0.58], ambCity: [0.2, 0.2, 0.3], house: [0.03, 0.02, 0.01], haze: [0.66, 0.4, 0.36], sea: [0.11, 0.1, 0.2], lights: 0.75, cityL: 0.22, sat: 1.12, vig: 0.2 }],
  [4, { zen: [0.09, 0.22, 0.6], hor: [0.86, 0.54, 0.28], glowCol: [1.0, 0.6, 0.28], glow: 0.95, twi: [0.26, 0.11, 0.025],
    cloudLit: [1.0, 0.74, 0.46], cloudDark: [0.38, 0.32, 0.42], cloudHor: [0.9, 0.64, 0.46], silver: 1.2, amb: [0.46, 0.43, 0.5], ambCity: [0.36, 0.37, 0.46], cityK: 0.5, expo: 1.05, haze: [0.9, 0.68, 0.48], hazeAmt: 0.3, sea: [0.16, 0.15, 0.22], lights: 0.15, cityL: 0.06, sat: 1.14 }],
  [14, { zen: [0.1, 0.28, 0.73], hor: [0.74, 0.74, 0.76], glowCol: [1.0, 0.84, 0.6], glow: 0.7, cloudLit: [1.0, 0.94, 0.84], silver: 0.9, amb: [0.58, 0.57, 0.62], ambCity: [0.56, 0.54, 0.58], expo: 0.96, haze: [0.8, 0.77, 0.76], hazeAmt: 0.3, sat: 1.1 }],
  [35, AM[6][1]],
];
const L0 = {}; for (const k in LOOK0) L0[k] = LOOK0[k];
[AM, PM].forEach(T => T.forEach(r => { r[1] = Object.assign({}, LOOK0, r[1]); }));
// the same moments when the sky is grey, or raining
const GREY = { sat: 0.9, con: 1.02, zen: [0.42, 0.45, 0.5], hor: [0.62, 0.64, 0.68], glow: 0.08, twi: [0, 0, 0], belt: [0, 0, 0], earthSh: [0, 0, 0], silver: 0.05,
  cloudLit: [0.78, 0.8, 0.84], cloudDark: [0.44, 0.47, 0.52], cloudHor: [0.66, 0.68, 0.72], cDark: 0.8, amb: [0.88, 0.9, 0.94], ambCity: [0.5, 0.52, 0.56], haze: [0.62, 0.64, 0.68], hazeAmt: 0.45, sea: [0.18, 0.22, 0.28] };
const WET = { sat: 0.84, zen: [0.2, 0.22, 0.26], hor: [0.34, 0.36, 0.4], cloudLit: [0.36, 0.38, 0.42], cloudDark: [0.14, 0.15, 0.18], cloudHor: [0.32, 0.34, 0.38], amb: [0.62, 0.64, 0.7], ambCity: [0.36, 0.38, 0.42],
  haze: [0.44, 0.46, 0.5], hazeAmt: 0.6, sea: [0.14, 0.16, 0.2], lights: 0.35, cityL: 0.2 };
function mixInto(out, a, b, t) { for (const k in a) { const va = a[k], vb = b[k] === undefined ? va : b[k]; out[k] = Array.isArray(va) ? va.map((v, i) => lerp(v, vb[i], t)) : lerp(va, vb, t); } return out; }
function keyed(T, el, out) {
  if (el <= T[0][0]) return mixInto(out, T[0][1], T[0][1], 0);
  for (let i = 0; i < T.length - 1; i++) if (el < T[i + 1][0]) { let w = (el - T[i][0]) / (T[i + 1][0] - T[i][0]); w = w * w * (3 - 2 * w); return mixInto(out, T[i][1], T[i + 1][1], w); }
  return mixInto(out, T[T.length - 1][1], T[T.length - 1][1], 0);
}

// ── framing: which part of the photograph fills this canvas, and the slow camera ──
const MOTION = { cinematic: { pan: 1, zoom: 0.045, period: 96 }, gentle: { pan: 0.5, zoom: 0.025, period: 120 }, still: { pan: 0, zoom: 0, period: 1 } }[OPT.motion || 'cinematic'] || { pan: 1, zoom: 0.045, period: 96 };
function crop(aspect, t) {
  const A0 = 4 / 3; let w, h, x0, y0;
  if (aspect >= A0) { w = 1; h = A0 / aspect; }
  else { h = aspect < 1 ? 0.8 : 1; w = aspect / A0 * h; }
  const z = 1 + MOTION.zoom * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI / MOTION.period));
  w /= z; h /= z;
  const focusX = aspect < 1 ? 0.52 : aspect < A0 ? 0.54 : 0.5;
  const slackX = Math.min(focusX - w / 2, 1 - w / 2 - focusX, 0.08);
  const cx = focusX + MOTION.pan * Math.max(0, slackX) * 0.8 * Math.sin(t * 2 * Math.PI / (MOTION.period * 1.37));
  x0 = clamp(cx - w / 2, 0, 1 - w);
  // short, wide bands (Duo closed, split view, the docked pane): lift the horizon so the sea and city clear the headline
  const wide = clamp((aspect - 1.7) / 0.3, 0, 1);
  const hzFrac = aspect >= A0 ? 0.6 - 0.08 * wide : aspect >= 1 ? 0.58 : 0.6;
  y0 = clamp(GEO.horizon - hzFrac * h + MOTION.pan * 0.006 * Math.sin(t * 2 * Math.PI / (MOTION.period * 0.83)), 0, 1 - h);
  return [x0, y0, w, h];
}

// ── driver: real clock, real sky, real weather ──
const nowFn = OPT.now || (() => new Date());
let wx = { cloud: 35, rain: 0, code: 1, wind: 12, windDir: 250, vis: 20000 }, wxT = Object.assign({}, wx), wxFirst = true;
const look = Object.assign({}, LOOK0); let S = null, phase = '';
function update() {
  if (!wxFirst) { const k = 0.08; wx.cloud = lerp(wx.cloud, wxT.cloud, k); wx.vis = lerp(wx.vis || 20000, wxT.vis || 20000, k); wx.wind = lerp(wx.wind || 10, wxT.wind || 10, k);
    wx.rain = wxT.rain; wx.code = wxT.code; let dd = ((wxT.windDir || 250) - (wx.windDir || 250) + 540) % 360 - 180; wx.windDir = ((wx.windDir || 250) + dd * k + 360) % 360; }
  const date = nowFn(); S = sky(date);
  const el = S.sun.el;
  const pm = (S.sun.az > 180);
  keyed(pm ? PM : AM, el, look);
  // weather
  const cover = clamp(wx.cloud / 100, 0, 1);
  let grey = smooth(0.62, 0.96, cover); if (wx.rain > 0) grey = Math.max(grey, 0.92);
  const wet = wx.rain > 0 ? 1 : 0;
  const day = smooth(-4, 6, el);
  if (grey > 0.001) { const g = mixInto({}, look, GREY, 1); for (const k of ['amb', 'ambCity', 'zen', 'hor', 'cloudLit', 'cloudDark', 'cloudHor', 'haze', 'sea']) g[k] = g[k].map(v => v * lerp(0.08, 1, day)); mixInto(look, Object.assign({}, look), g, grey * smooth(-8, 4, el)); }
  if (wet) mixInto(look, Object.assign({}, look), Object.assign({}, look, WET, { amb: WET.amb.map(v => v * lerp(0.12, 1, day)), ambCity: WET.ambCity.map(v => v * lerp(0.1, 1, day)), zen: WET.zen.map(v => v * lerp(0.08, 1, day)), hor: WET.hor.map(v => v * lerp(0.1, 1, day)),
    cloudLit: WET.cloudLit.map(v => v * lerp(0.1, 1, day)), cloudDark: WET.cloudDark.map(v => v * lerp(0.1, 1, day)), cloudHor: WET.cloudHor.map(v => v * lerp(0.1, 1, day)), haze: WET.haze.map(v => v * lerp(0.1, 1, day)), lights: Math.max(look.lights, WET.lights), cityL: Math.max(look.cityL, WET.cityL) }), 0.85);
  look.cover = wet ? 1 : lerp(0, 1, Math.pow(cover, 0.85));
  look.cSoftW = lerp(0.2, 0.32, grey);
  look.stars *= 1 - cover;
  const fog = (wx.code === 45 || wx.code === 48) ? 0.6 : clamp((8000 - (wx.vis || 20000)) / 8000, 0, 0.7);
  look.fog = fog; look.fogCol = look.haze.map(v => v * 1.05 + 0.02);
  look.rain = wet; look.wet = wet;
  phase = (pm ? 'pm ' : 'am ') + el.toFixed(1) + '°';
}
function frameUniforms(t) {
  const L = look, el = S.sun.el;
  U('uExpo', L.expo); U('uSat', L.sat); U('uCon', L.con); U('uTint', L.tint); U('uVig', L.vig); U('uGrain', L.grain);
  U('uZen', L.zen); U('uHor', L.hor); U('uGlowCol', L.glowCol); U('uGlow', L.glow * (1 - 0.85 * smooth(0.6, 1, wx.cloud / 100))); U('uTwi', L.twi); U('uBelt', L.belt); U('uEarthSh', L.earthSh); U('uEarthAmt', L.earthAmt); U('uPol', L.pol); U('uHouse', L.house);
  U('uCloudLit', L.cloudLit); U('uCloudDark', L.cloudDark); U('uCloudHor', L.cloudHor); U('uSilver', L.silver); U('uCDark', L.cDark); U('uCSoft', L.cSoftW || L.cSoft); U('uCover', L.cover); U('uCScale', 1.0);
  U('uAmb', L.amb); U('uAmbCity', L.ambCity); U('uSunK', L.sunK); U('uCityK', L.cityK); U('uHaze', L.haze); U('uHazeAmt', L.hazeAmt); U('uSea', L.sea); U('uLamp', L.lamp);
  U('uLights', L.lights); U('uCityL', L.cityL); U('uStars', L.stars); U('uFog', L.fog); U('uFogCol', L.fogCol); U('uRain', L.rain); U('uWet', L.wet);
  // the sun where it really is above Yarze
  const sd = dirOf(S.sun.az, el); U('uSun', sd);
  const p = toUV(sd);
  const cover = clamp(wx.cloud / 100, 0, 1), rainy = wx.rain > 0;
  let hidden = 0;                                                         // behind the hill, the neighbour, or out of frame below the terrain
  const sl = p.front ? skylineAt(p.u) : null;
  if (sl !== null && p.v > 0 && p.v < 1) hidden = smooth(sl - 0.006, sl + 0.006, p.v);
  else { const tr = S.sun.az < 200 ? 8 : 3; hidden = 1 - smooth(tr - 1.5, tr + 1.5, el); }
  const veil = rainy ? 1 : smooth(0.55, 0.98, cover);
  U('uSunDisc', (1 - veil) * smooth(-1.2, 0.5, el) * (1 - hidden));
  U('uSeaSun', (1 - veil) * smooth(-0.6, 1.5, el) * smooth(45, 20, Math.abs(((S.sun.az - 298.36 + 540) % 360) - 180)) * (1 - smooth(25, 45, el)));
  // direct light: warm and weak when low (more air to cross), gone when hidden or overcast
  const e = Math.max(el, 0.2) * D2R, m = 1 / (Math.sin(e) + 0.50572 * Math.pow(Math.max(el, 0.2) + 6.07995, -1.6364));
  const T = [Math.exp(-0.06 * m), Math.exp(-0.13 * m), Math.exp(-0.3 * m)];
  const str = 2.3 * smooth(-0.5, 4, el) * (1 - hidden) * (1 - veil * 0.94) * (1 - 0.35 * smooth(0.3, 0.7, cover));
  U('uSunCol', T.map(v => v * str)); U('uSunDirect', str > 0.002 ? 1 : 0);
  // moon
  const md = dirOf(S.moon.az, S.moon.el); U('uMoon', md);
  const night = 1 - smooth(-6, 2, el);
  U('uMoonI', S.moon.el > -1 ? night * (1 - veil * 0.9) * (0.25 + 0.75 * S.frac) * smooth(-1, 1, S.moon.el) : 0);
  // light direction on the moon's face (towards the sun), in the moon's own screen frame
  const ax = [md[1], -md[0], 0], axn = Math.hypot(ax[0], ax[1]) || 1; ax[0] /= axn; ax[1] /= axn;
  const ay = [ax[1] * md[2] - 0, -ax[0] * md[2], ax[0] * md[1] - ax[1] * md[0]];
  const tos = [sd[0] - md[0], sd[1] - md[1], sd[2] - md[2]], tx = tos[0] * ax[0] + tos[1] * ax[1], ty = tos[0] * ay[0] + tos[1] * ay[1] + tos[2] * ay[2], tn = Math.hypot(tx, ty) || 1;
  U('uMoonL', [Math.sin(S.inc) * tx / tn, Math.sin(S.inc) * ty / tn, Math.cos(S.inc)]);
  U('uLST', S.lst);
  // clouds drift with the wind (the layer moves where the wind blows to)
  const to = ((wx.windDir || 250) + 180) * D2R, spd = 0.001 + 0.00025 * clamp(wx.wind || 10, 0, 60);
  U('uWind', [Math.sin(to) * spd * LIVE.clouds, Math.cos(to) * spd * LIVE.clouds]);
  const dsp = (0.0008 + 0.00004 * clamp(wx.wind || 10, 0, 60)) * LIVE.clouds; U('uDrift', [Math.sin(to) * dsp, Math.cos(to) * dsp]);
  // live touches
  const dayish = smooth(2, 10, el) * (rainy ? 0 : 1);
  U('uSway', LIVE.sway * (0.45 + clamp((wx.wind || 10) / 30, 0, 1)) * (rainy ? 1.4 : 1));
  U('uTwinkle', LIVE.twinkle); U('uBirds', LIVE.birds * dayish * (1 - smooth(0.7, 1, cover)));
  U('uPlane', LIVE.plane * night * (1 - veil)); U('uMast', night * LIVE.mast); U('uDbg', Q.has('dbg') ? 1 : 0);
}
const LIVE = OPT.motion === 'still' ? { clouds: 0, sway: 0, twinkle: 0, birds: 0, plane: 0, mast: 1 } : { clouds: 1, sway: 1, twinkle: 0.85, birds: 1, plane: 1, mast: 1 };

// ── textures ──
const NAMES = ['plate.jpg', 'sky.png', 'zones.png', 'fg.png', 'fg2.png', 'lights.png', 'night.png', 'noise.png', 'clouds.jpg'];
const UNI = ['uPlate', 'uSky', 'uZones', 'uFg', 'uFg2', 'uLightMap', 'uNight', 'uNoise', 'uClouds'];
const VER = OPT.ver || '1';
const imgs = NAMES.map(n => { const i = new Image(); i.decoding = 'async'; i.src = BASE + n + '?v=' + VER; return i; });
let loaded = 0, ready = false;
function onLoad() { if (++loaded < imgs.length) return;
  imgs.forEach((im, k) => { texFrom(im, k, { srgb: k === 0, repeat: k === 7, mips: k === 0 || k === 7 || k === 6 || k === 8 }); gl.uniform1i(UL[UNI[k]].loc, k); });
  ready = true; start(); }
imgs.forEach(im => { if (im.complete && im.naturalWidth) onLoad(); else { im.addEventListener('load', onLoad); im.addEventListener('error', () => fail('picture did not load: ' + im.src)); } });

// ── adaptive loop (same rules as before: give up sharpness first, then frames, then hand back to still pictures) ──
const maxW = OPT.maxWidth || 1920, minScale = OPT.minScale || 0.45, minFps = OPT.minFps || 0;
let fpsCap = OPT.fps || 30, scale = OPT.scale || 1, cw = 0, chh = 0;
function fit() {
  const w = canvas.clientWidth || 1280, h = canvas.clientHeight || 720, pr = Math.min(window.devicePixelRatio || 1, 2);
  let W2 = Math.round(Math.min(maxW, w * pr) * scale); W2 = Math.max(240, W2); const H2 = Math.max(120, Math.round(W2 * h / w));
  if (W2 !== cw || H2 !== chh) { cw = W2; chh = H2; canvas.width = W2; canvas.height = H2; gl.viewport(0, 0, W2, H2); }
}
const api = { fps: 0, scale: 1, running: false, failed: false,
  setWeather(o) { wxT = Object.assign({}, wxT, { cloud: +o.cloud || 0, rain: +o.rain || 0, code: +o.code || 0 }, o.wind != null ? { wind: +o.wind } : {}, o.windDir != null ? { windDir: +o.windDir } : {}, o.vis != null ? { vis: +o.vis } : {});
    if (wxFirst || OPT.manual) { wx = Object.assign({}, wxT); wxFirst = false; } if (ready) update(); },
  stop() { api.running = false; }, info: () => phase + ' ' + cw + 'x' + chh + ' ' + api.fps.toFixed(0) + 'fps',
  sky: () => S, look: () => look };
let last = 0, lastUp = 0, acc = 0, n = 0, slow = 0, t0 = 0, rounds = 0, big = 0; const probe = new Uint8Array(4);
const T0 = OPT.clock != null ? OPT.clock : null;
function draw(now) {
  const t = T0 != null ? T0 : now / 1000;
  if (now - lastUp > 1000 || !S) { lastUp = now; update(); fit(); }
  frameUniforms(t);
  U('uCrop', crop(cw / chh, t)); U('uTime', t); U('uRes', [cw, chh]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function frame(now) {
  if (!api.running) return; requestAnimationFrame(frame);
  if (now - last < 1000 / fpsCap - 3) return;
  const dt = now - last; last = now;
  draw(now);
  if (OPT.clock != null) return;
  big = dt >= 500 ? big + 1 : 0;
  if (document.hidden) { acc = 0; n = 0; big = 0; }
  else if (big >= 4 && now - t0 > 2500) { fail('far too slow: ' + dt.toFixed(0) + ' ms a frame'); return; }
  else if (now - t0 > 2500 && (dt < 500 || big >= 3)) { acc += dt; n++;
    if (n >= 45 || (acc > 2500 && n >= 4)) { const avg = acc / n, target = 1000 / fpsCap; api.fps = 1000 / avg; acc = 0; n = 0;
      let late = avg > target * 1.45 && avg > 30;
      if (late && avg > 250) { fail('far too slow: ' + avg.toFixed(0) + ' ms a frame'); return; }
      if (late) { const p0 = performance.now(); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe); if (performance.now() - p0 < Math.min(avg * 0.5, target)) late = false; }
      if (late) {
        if (scale > minScale * 1.02) { scale = Math.max(minScale, scale * Math.max(0.5, Math.min(0.8, Math.sqrt(target * 1.15 / avg)))); slow = 0; cw = 0; fit(); }
        else if (minFps && fpsCap > minFps) { fpsCap = minFps; slow = 0; }
        else if (++slow >= 2 && avg > 62) { fail('too slow: ' + avg.toFixed(0) + ' ms a frame'); return; }
      } else slow = 0;
      api.scale = scale; if (OPT.onPerf && (++rounds <= 6 || rounds % 40 === 0)) OPT.onPerf(api.info()); } }
}
api.frame = (now) => { if (ready) draw(now == null ? performance.now() : now); };
// folding, unfolding or turning the phone: resize the picture at once (the loop only re-checks the size once a second)
function refit() { if (!ready || api.failed || !api.running) return; const a = cw, b = chh; fit(); if (cw !== a || chh !== b) draw(performance.now()); }
try { if (window.ResizeObserver) new ResizeObserver(refit).observe(canvas); } catch (e) {}
window.addEventListener('resize', refit);
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); api.running = false; api.failed = true; if (OPT.onFail) OPT.onFail('graphics context lost'); });
let retryable = false, retries = 0;
function fail(msg) { api.failed = true; api.running = false; retryable = true; if (OPT.onFail) OPT.onFail(msg); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !api.failed || !retryable || retries >= 3) return;
  retries++; retryable = false; scale = OPT.scale || 1; fpsCap = OPT.fps || 30; slow = 0; acc = 0; n = 0; big = 0; cw = 0;
  api.failed = false; api.running = true; t0 = last = performance.now(); fit(); requestAnimationFrame(frame); if (OPT.onReady) OPT.onReady();
});
function start() { update(); fit(); api.running = true; t0 = last = performance.now(); if (OPT.manual) { draw(performance.now()); if (OPT.onReady) OPT.onReady(); return; } requestAnimationFrame(frame); if (OPT.onReady) OPT.onReady(); }
return api;
};
