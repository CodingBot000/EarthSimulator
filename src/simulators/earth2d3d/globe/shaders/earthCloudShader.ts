export const earthCloudVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPosition;

  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const earthCloudFragmentShader = /* glsl */ `
  uniform sampler2D cloudMap;
  uniform float cloudOffset;
  uniform vec3 sunDirectionView;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPosition;

  void main() {
    float coverage = texture2D(cloudMap, vec2(fract(vUv.x + cloudOffset), vUv.y)).r;
    float light = max(dot(normalize(vNormalView), normalize(sunDirectionView)), 0.0);
    float rim = pow(1.0 - max(dot(normalize(vNormalView), normalize(vViewPosition)), 0.0), 2.0);
    float alpha = smoothstep(0.18, 0.82, coverage) * (0.45 + light * 0.42 + rim * 0.16);
    gl_FragColor = vec4(vec3(0.88, 0.95, 1.0) * (0.5 + light * 0.5), alpha * 0.72);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
