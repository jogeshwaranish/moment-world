// Soft darkening where things touch or fold, worked out from how far away each
// pixel is. Drawn at half size, smoothed, then multiplied over the picture.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D depth; uniform mat4 unproject; uniform float near, far;
  float away(vec2 p){ float z = texture2D(depth, p).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
  vec3 place(vec2 p){ vec4 v = unproject * vec4(p * 2.0 - 1.0, texture2D(depth, p).x * 2.0 - 1.0, 1.0); return v.xyz / v.w; }`;

export class ContactShade extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.small = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const shared = { depth: { value: null }, unproject: { value: camera.projectionMatrixInverse }, near: { value: 0.1 }, far: { value: 100 } };
    this.find = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { ...shared, project: { value: camera.projectionMatrix }, radius: { value: 0.2 }, size: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 u; uniform mat4 project; uniform float radius; uniform vec2 size; ${DEPTH}
        void main(){
          float d = away(u);
          if (d > 26.0) { gl_FragColor = vec4(1.0); return; }
          vec3 p = place(u); vec2 px = 1.0 / size;
          vec3 l = p - place(u - vec2(px.x, 0.0)), r = place(u + vec2(px.x, 0.0)) - p, b = p - place(u - vec2(0.0, px.y)), t = place(u + vec2(0.0, px.y)) - p;
          vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
          float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831, sum = 0.0;
          for (int i = 0; i < 14; i++) {
            float k = (float(i) + 0.5) / 14.0, a = turn + float(i) * 2.399963, up = 1.0 - k * 0.85, s = sqrt(1.0 - up * up);
            vec3 v = vec3(cos(a) * s, sin(a) * s, up);
            vec3 side = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
            vec3 q = p + (side * v.x + cross(n, side) * v.y + n * v.z) * radius * (0.12 + k * k * 0.88) + n * 0.004;
            vec4 c = project * vec4(q, 1.0); vec2 at = c.xy / c.w * 0.5 + 0.5;
            float gap = -q.z - away(at);
            sum += smoothstep(0.002, 0.012, gap) * smoothstep(radius * 2.2, radius * 0.5, gap);
          }
          gl_FragColor = vec4(vec3(mix(1.0, pow(1.0 - sum / 14.0, 1.35), smoothstep(26.0, 12.0, d))), 1.0);
        }`,
    }));
    this.lay = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { ...shared, picture: { value: null }, shade: { value: this.small.texture }, size: { value: new THREE.Vector2() }, power: { value: 0.8 } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 u; uniform sampler2D picture, shade; uniform vec2 size; uniform float power; ${DEPTH}
        void main(){
          float d = away(u), sum = 0.0, all = 0.0;
          for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 at = u + vec2(x, y) / size; float w = exp(-abs(away(at) - d) * 22.0 / max(d, 0.4)) + 0.0001; sum += texture2D(shade, at).r * w; all += w; }
          vec4 c = texture2D(picture, u);
          // Bright things like lamps and the sun are left alone.
          float keep = smoothstep(1.0, 2.2, max(c.r, max(c.g, c.b)));
          gl_FragColor = vec4(c.rgb * mix(1.0, mix(sum / all, 1.0, keep), power), c.a);
        }`,
    }));
  }
  setSize(w, h) {
    const a = Math.ceil(w / 2), b = Math.ceil(h / 2);
    this.small.setSize(a, b);
    this.find.material.uniforms.size.value.set(a, b); this.lay.material.uniforms.size.value.set(a, b);
  }
  render(renderer, write, read) {
    for (const q of [this.find, this.lay]) { const v = q.material.uniforms; v.depth.value = read.depthTexture; v.near.value = this.camera.near; v.far.value = this.camera.far; }
    renderer.setRenderTarget(this.small); this.find.render(renderer);
    this.lay.material.uniforms.picture.value = read.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.lay.render(renderer);
  }
}
