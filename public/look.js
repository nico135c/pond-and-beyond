// The look of the world: a tiny planet drawn in big pixels, with few colours and dark outlines.
// Every model gets this look by itself. Change the colours here to give the whole world another mood.
import * as THREE from "three";

export const COLORS = {
  grass: "#2fa58d", stripe: "#269480", blade: "#56c79f", sand: "#ffe2ab",
  water: "#8fe0d6", foam: "#fffaf0",
  pine: "#15616d", pineTop: "#1d7a7c", ball: "#f2694b", ballTop: "#ff8f5e", ballShade: "#b8405a",
  trunk: "#5b3a4e", rock: "#a198b8", rockShade: "#756c94", reed: "#7a3f4a", lily: "#1f8a78", blossom: "#ff9fb0", heart: "#ffc145",
};
// The sky and the light at a few hours of the day. In between, the world fades from one to the next.
//   horizon, sky, top   from low to high. The fog has the colour of the horizon.
//   disc                the sun, or the moon at night
//   light, air          what the sun lights up, and what the sky lights up everywhere, with how strong they are
const HOURS = [
  { hour: 5, horizon: "#5a5a9e", sky: "#343a78", top: "#1d1f4d", disc: "#f1ecff", light: ["#a9b8ff", 1.1], air: ["#8f9be8", 1.3] },
  { hour: 7, horizon: "#ffd3bd", sky: "#f2a3b3", top: "#8c86c9", disc: "#fff0d8", light: ["#ffcfb0", 1.7], air: ["#f6dcf0", 1.9] },
  { hour: 9.5, horizon: "#fff0cd", sky: "#a5e0e6", top: "#5fb0e0", disc: "#fffdf0", light: ["#fff0cc", 2.1], air: ["#f4fbff", 2.3] },
  { hour: 15, horizon: "#ffeec4", sky: "#a5dce0", top: "#5fa8dc", disc: "#fffbe6", light: ["#ffeabf", 2.1], air: ["#f8f8ff", 2.3] },
  { hour: 18, horizon: "#ffd9a0", sky: "#f08a6c", top: "#8a4a78", disc: "#fff3d0", light: ["#ffd9a8", 2], air: ["#fff4ea", 2.1] },
  { hour: 20.5, horizon: "#d98a8f", sky: "#7d4f8f", top: "#33306b", disc: "#ffe0c0", light: ["#e0a8c0", 1.4], air: ["#b9a2dc", 1.6] },
  { hour: 22, horizon: "#5a5a9e", sky: "#343a78", top: "#1d1f4d", disc: "#f1ecff", light: ["#a9b8ff", 1.1], air: ["#8f9be8", 1.3] },
];
const SUNRISE = 6;
const SUNSET = 21;

// What the world looks like at an hour, such as 13.5 for half past one.
export function lookAt(hour) {
  const next = HOURS.findIndex(look => look.hour > hour);
  const to = HOURS[Math.max(0, next)];
  const from = HOURS.at(next - 1);
  const long = (to.hour - from.hour + 24) % 24;
  const part = ((hour - from.hour + 24) % 24) / long;
  const mix = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), part);
  const lamp = name => ({ color: mix(from[name][0], to[name][0]), strength: THREE.MathUtils.lerp(from[name][1], to[name][1], part) });
  const day = hour > SUNRISE && hour < SUNSET;
  const [rise, set] = day ? [SUNRISE, SUNSET] : [SUNSET, SUNRISE + 24];
  const way = ((hour < rise ? hour + 24 : hour) - rise) / (set - rise); // 0 when it comes up, 1 when it goes down
  return {
    horizon: mix(from.horizon, to.horizon), sky: mix(from.sky, to.sky), top: mix(from.top, to.top), disc: mix(from.disc, to.disc),
    light: lamp("light"), air: lamp("air"),
    height: -0.36 + 0.4 * Math.sin(way * Math.PI) ** 0.6, // of the sun or moon. The planet hides it below about -0.3.
    moon: day ? 0 : 1,
    stars: THREE.MathUtils.smoothstep(Math.abs(hour - 13.25), 7.2, 9),
  };
}

const INK = "#1b1f3b"; // outlines and the night side of things
const PIXELS_HIGH = 380; // about how many pixels the world is high. Fewer is more retro, and faster.
const SHADES = 20; // steps per colour channel
const CURVE = 0.0042; // how round the planet is. 0 is flat.

// Bends everything down that is far from the camera. Only in the picture, so the rest of the code can think in flat ground.
// The shadows have a camera without perspective, and stay flat.
THREE.ShaderChunk.project_vertex = THREE.ShaderChunk.project_vertex.replace("gl_Position =", `
  if (projectionMatrix[2][3] < 0.0) {
    vec3 up = viewMatrix[1].xyz;
    float above = dot(mvPosition.xyz, up);
    mvPosition.xyz -= up * (dot(mvPosition.xyz, mvPosition.xyz) - above * above) * ${CURVE};
  }
  gl_Position =`);

// Three flat tones instead of soft shading.
const tones = new THREE.DataTexture(new Uint8Array([105, 105, 185, 255]), 4, 1, THREE.RedFormat);
tones.needsUpdate = true;

export function paint(options) {
  return new THREE.MeshToonMaterial({ gradientMap: tones, ...options });
}

// A huge ball around the camera, with the sun or moon low above the horizon. Call show with a look from lookAt.
export function makeSky(size) {
  const uniforms = Object.fromEntries(["horizon", "sky", "top", "disc"].map(name => [name, { value: new THREE.Color() }]));
  for (const name of ["height", "moon", "stars", "time"]) uniforms[name] = { value: 0 };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 toSky;
      void main() {
        toSky = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 toSky;
      uniform vec3 horizon, sky, top, disc;
      uniform float height, moon, stars, time;

      void main() {
        vec3 to = normalize(toSky);
        vec3 color = mix(horizon, sky, smoothstep(-0.2, 0.02, to.y));
        color = mix(color, top, smoothstep(-0.02, 0.3, to.y));

        // Stars: one in some of the squares of a grid, each blinking in its own rhythm.
        vec2 grid = vec2(atan(to.x, -to.z), to.y) * 60.0;
        float chance = fract(sin(dot(floor(grid), vec2(12.99, 78.23))) * 43758.5);
        float star = step(0.93, chance) * step(length(fract(grid) - 0.5), 0.09 + 0.09 * fract(chance * 91.0));
        color = mix(color, disc, star * stars * smoothstep(-0.2, -0.05, to.y) * (0.65 + 0.35 * sin(time + chance * 900.0)));

        vec3 middle = normalize(vec3(0.17, height, -1.0));
        float size = mix(0.125, 0.08, moon);
        vec2 on = (to.xy - middle.xy) / size;
        float away = distance(to, middle) / size;
        color = mix(color, horizon, 0.45 * smoothstep(2.7, 0.96, away)); // glow
        float crater = min(min(length(on - vec2(-0.35, 0.25)) / 0.28, length(on - vec2(0.3, -0.3)) / 0.36), length(on - vec2(0.38, 0.42)) / 0.17);
        vec3 face = mix(disc, disc * vec3(0.72, 0.72, 0.85), moon * step(crater, 1.0));
        gl_FragColor = vec4(mix(color, face, step(away, 1.0)), 1.0);
      }`,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 32), material);
  ball.show = (look, seconds) => {
    for (const name in uniforms) if (name in look) uniforms[name].value = look[name];
    uniforms.time.value = seconds;
  };
  return ball;
}

// Draws the world small, then enlarges it with outlines and fewer shades.
export function makePicture(renderer) {
  const small = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    uniforms: {
      picture: { value: small.texture }, depth: { value: small.depthTexture },
      ink: { value: new THREE.Color(INK) }, near: { value: 1 }, far: { value: 1 },
    },
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `
      uniform sampler2D picture, depth;
      uniform vec3 ink;
      uniform float near, far;

      // One divided by the distance. That changes evenly over a flat surface, so only real edges stand out.
      float closeness(ivec2 at) {
        at = clamp(at, ivec2(0), textureSize(depth, 0) - 1);
        return mix(1.0 / near, 1.0 / far, texelFetch(depth, at, 0).r);
      }

      // A pattern of 4 by 4 pixels that mixes two shades, like old games did.
      float dither(ivec2 at) {
        int x = at.x & 3, y = at.y & 3, mixed = x ^ y;
        return float(((mixed & 1) << 3) | ((y & 1) << 2) | (mixed & 2) | ((y & 2) >> 1)) / 16.0 - 0.47;
      }

      void main() {
        ivec2 at = ivec2(gl_FragCoord.xy);
        vec3 color = texelFetch(picture, at, 0).rgb;
        float here = closeness(at);
        float across = 2.0 * here - closeness(at + ivec2(1, 0)) - closeness(at - ivec2(1, 0));
        float along = 2.0 * here - closeness(at + ivec2(0, 1)) - closeness(at - ivec2(0, 1));
        float edge = step(0.045, max(across, along) / here) * smoothstep(0.022, 0.05, here); // none far away
        color = mix(color, ink, edge * 0.75);
        color = linearToOutputTexel(vec4(color, 1.0)).rgb;
        gl_FragColor = vec4(floor(color * ${SHADES}.0 + 0.5 + 0.55 * dither(at)) / ${SHADES}.0, 1.0);
      }`,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  screen.frustumCulled = false;
  const flat = new THREE.Camera();

  return {
    resize(width, height) {
      const pixel = Math.max(1, Math.round(height / PIXELS_HIGH)); // whole numbers keep all pixels the same size
      const size = [Math.ceil(width / pixel), Math.ceil(height / pixel)];
      small.setSize(...size);
      renderer.setPixelRatio(1);
      renderer.setSize(...size, false);
      Object.assign(renderer.domElement.style, { width: `${size[0] * pixel}px`, height: `${size[1] * pixel}px` });
    },
    draw(scene, camera) {
      material.uniforms.near.value = camera.near;
      material.uniforms.far.value = camera.far;
      renderer.setRenderTarget(small);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(screen, flat);
    },
  };
}
