// The look of the world: a tiny planet drawn in big pixels, with few colours and dark outlines.
// Every model gets this look by itself. Change the colours here to give the whole world another mood.
import * as THREE from "three";

export const COLORS = {
  horizon: "#ffd9a0", sky: "#f08a6c", night: "#8a4a78", sun: "#fff3d0",
  grass: "#2fa58d", stripe: "#269480", blade: "#56c79f", sand: "#ffe2ab",
  water: "#8fe0d6", shine: "#ffd0a0", foam: "#fffaf0",
  pine: "#15616d", pineTop: "#1d7a7c", ball: "#f2694b", ballTop: "#ff8f5e", trunk: "#5b3a4e", rock: "#8f86a8",
};
const INK = "#1b1f3b"; // outlines and the night side of things
const PIXELS_HIGH = 270; // about how many pixels the world is high. Fewer is more retro, and faster.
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

// A huge ball around the camera, with the sun low above the horizon.
export function makeSky(size) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: Object.fromEntries(["horizon", "sky", "night", "sun"].map(name => [name, { value: new THREE.Color(COLORS[name]) }])),
    vertexShader: `
      varying vec3 toSky;
      void main() {
        toSky = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 toSky;
      uniform vec3 horizon, sky, night, sun;
      void main() {
        vec3 to = normalize(toSky);
        vec3 color = mix(horizon, sky, smoothstep(-0.2, 0.02, to.y));
        color = mix(color, night, smoothstep(-0.02, 0.3, to.y));
        float away = distance(to, normalize(vec3(0.17, -0.1, -1.0)));
        color = mix(color, horizon, 0.45 * smoothstep(0.34, 0.12, away)); // glow
        gl_FragColor = vec4(mix(color, sun, step(away, 0.125)), 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(size, 32, 32), material);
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
