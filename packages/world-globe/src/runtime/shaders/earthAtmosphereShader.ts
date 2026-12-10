export const earthAtmosphereVertexShader = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPosition;

  void main() {
    vNormalView = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const earthAtmosphereFragmentShader = /* glsl */ `
  uniform vec3 sunDirectionView;
  varying vec3 vNormalView;
  varying vec3 vViewPosition;

  void main() {
    vec3 normalView = normalize(vNormalView);
    vec3 viewDirection = normalize(vViewPosition);
    float rim = pow(1.0 - max(dot(normalView, viewDirection), 0.0), 2.15);
    float sunlight = 0.28 + 0.72 * max(dot(normalView, normalize(sunDirectionView)), 0.0);
    vec3 atmosphere = mix(vec3(0.03, 0.25, 0.55), vec3(0.18, 0.72, 1.0), sunlight);
    gl_FragColor = vec4(atmosphere, rim * (0.34 + sunlight * 0.22));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
