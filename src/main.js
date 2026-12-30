import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { makeGround } from './geo.js';
import { buildHouses } from './facade.js';

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = .75;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.append(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, .1, 4000);
const size = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight); };
addEventListener('resize', size); size();

// Low autumn afternoon sun from the south-west.
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(66), THREE.MathUtils.degToRad(-38));
const sky = new SkyMesh();
sky.scale.setScalar(3000);
sky.turbidity.value = 3; sky.rayleigh.value = 1.1; sky.mieCoefficient.value = .004; sky.mieDirectionalG.value = .8;
sky.sunPosition.value.copy(sunDir);
const skyScene = new THREE.Scene(); skyScene.add(sky);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(skyScene).texture;
scene.environmentIntensity = .55;
scene.add(sky);
scene.fog = new THREE.FogExp2(0xb9cbdc, .0011);

const sun = new THREE.DirectionalLight(0xffe2b8, 5.5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 1, far: 700 });
sun.shadow.bias = -.0004; sun.shadow.normalBias = .06;
scene.add(sun, sun.target);

const world = await fetch('/world/world.json').then(r => r.json());
const ground = makeGround(world.buildings);

const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
const houses = buildHouses(world, ground, scene);

const N = 132, S = 660, tg = new THREE.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2), tp = tg.attributes.position;
for (let i = 0; i < tp.count; i++) tp.setY(i, ground(tp.getX(i), -tp.getZ(i)));
tg.computeVertexNormals();
add(tg, new THREE.MeshStandardNodeMaterial({ color: '#4c4d50', roughness: .92 }));

// Fixed views, so every step is compared from the same spot: [eye x, y, height, look x, y, height]
const VIEWS = {
  kreuzung: [-14, -62, 1.7, 2, 60, 6],
  kastanien: [-28, -78, 1.7, -110, -196, 5],
  viadukt: [-12, -150, 1.7, -4, -20, 5],
  oben: [-150, -210, 130, 0, 0, 0],
};
const view = name => {
  const [x, y, h, a, b, c] = VIEWS[name] ?? VIEWS.kreuzung;
  camera.position.set(x, ground(x, y) + h, -y); camera.lookAt(a, ground(a, b) + c, -b);
  sun.target.position.set(x + (a - x) * .4, 0, -(y + (b - y) * .4));
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 350);
};
view(new URLSearchParams(location.search).get('view'));
window.__bb = { houses: houses.stats, view, renderer, scene, camera, sun, VIEWS };
document.getElementById('msg').remove();
renderer.setAnimationLoop(() => renderer.render(scene, camera));
