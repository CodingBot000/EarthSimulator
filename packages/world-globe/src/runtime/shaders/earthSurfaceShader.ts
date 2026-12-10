export const earthSurfaceVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vTangentView;
  varying vec3 vViewPosition;
  attribute vec4 tangent;

  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vTangentView = normalize(normalMatrix * tangent.xyz);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const earthSurfaceFragmentShader = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D normalMap;
  uniform sampler2D oceanMask;
  uniform sampler2D cloudMap;
  uniform float normalStrength;
  uniform float exposure;
  uniform float cloudShadowStrength;
  uniform float cloudOffset;
  uniform vec3 sunDirectionView;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vTangentView;
  varying vec3 vViewPosition;

  void main() {
    vec3 baseColor = texture2D(dayMap, vUv).rgb;
    float water = texture2D(oceanMask, vUv).r;
    vec3 sampledNormal = texture2D(normalMap, vUv).xyz * 2.0 - 1.0;
    sampledNormal.xy *= normalStrength * (1.0 - water);

    vec3 normalView = normalize(vNormalView);
    vec3 tangentView = normalize(vTangentView);
    vec3 bitangentView = normalize(cross(normalView, tangentView));
    vec3 surfaceNormal = normalize(mat3(tangentView, bitangentView, normalView) * sampledNormal);
    vec3 lightDirection = normalize(sunDirectionView);
    vec3 viewDirection = normalize(vViewPosition);
    float diffuse = max(dot(surfaceNormal, lightDirection), 0.0);

    float cloud = texture2D(cloudMap, vec2(fract(vUv.x + cloudOffset), vUv.y)).r;
    float cloudShadow = 1.0 - cloud * cloudShadowStrength * smoothstep(0.0, 0.42, diffuse);
    vec3 litColor = baseColor * (0.18 + diffuse * 0.94) * cloudShadow;

    vec3 halfDirection = normalize(lightDirection + viewDirection);
    float specular = pow(max(dot(surfaceNormal, halfDirection), 0.0), 132.0) * water * 0.24;
    float fresnel = pow(1.0 - max(dot(normalView, viewDirection), 0.0), 3.2);
    vec3 color = litColor + vec3(0.62, 0.78, 0.92) * specular;
    color += vec3(0.05, 0.28, 0.5) * fresnel * 0.38;
    gl_FragColor = vec4(color * exposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
