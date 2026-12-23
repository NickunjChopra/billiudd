// Speed lens: after the frame is drawn, bend and streak its edges outwards. Skipped entirely at normal speed.
import * as THREE from 'three';

export function createWarp(renderer) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const size = new THREE.Vector2();
  let frame = null, amount = 0;
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { map: { value: null }, k: { value: 0 }, aspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // The frame is already in screen colours, so it is copied through without conversion.
    fragmentShader: `uniform sampler2D map; uniform float k, aspect; varying vec2 vUv;
      void main(){
        vec2 c = vec2(0.5, 0.54), d = vUv - c;
        // 0 in the middle, 1 in the corners, whatever the screen shape
        float r = length(d * vec2(aspect, 1.0)) / length(vec2(aspect, 1.0) * 0.5);
        float edge = smoothstep(0.28, 1.05, r) * k;
        // sampling nearer the middle stretches the picture outwards and never leaves the frame
        float bend = 1.0 - 0.16 * edge, streak = 0.05 * edge;
        // shifting the samples per pixel melts them into one smooth streak instead of ghost copies
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 6; i++) {
          float t = (float(i) + jitter) / 6.0;
          vec3 s = texture2D(map, c + d * (bend - streak * t)).rgb;
          // the first samples lean red, the last lean blue: a faint colour fringe
          sum += s * vec3(1.3 - 0.6 * t, 1.0, 0.7 + 0.6 * t);
        }
        gl_FragColor = vec4(sum / 6.0, 1.0);
      }`,
  });
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  return {
    get amount() { return amount; },
    // target 0..1
    update(dt, target) {
      amount += ((calm ? 0 : target) - amount) * (1 - Math.exp(-dt * (target > amount ? 5 : 2.5)));
    },
    render() {
      if (amount < 0.02) return;
      renderer.getDrawingBufferSize(size);
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new THREE.FramebufferTexture(size.x, size.y);
        frame.minFilter = frame.magFilter = THREE.LinearFilter;
        material.uniforms.map.value = frame;
      }
      renderer.copyFramebufferToTexture(frame);
      material.uniforms.k.value = amount;
      material.uniforms.aspect.value = size.x / size.y;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = auto;
    },
  };
}
