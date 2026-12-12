import * as THREE from 'three';
import { TeapotGeometry } from '@/core/geometries/TeapotGeometry.js';
import App from "@/core/app/App";

/**
 * 创建空组，供调用方组织一组共享父级变换的对象。
 * @returns 名为 Group 的新组，尚未挂到场景树。
 */
export function Group() {
    const group = new THREE.Group();
    group.name = 'Group';

    return group;
}

/**
 * 在局部原点创建边长为 1 个场景单位的立方体。
 * @returns 使用独立标准材质的 Box 网格，需由调用方加入场景。
 * @example
 * const box = Box();
 * box.name = 'DemoBox';
 * App.execute(new AddObjectCommand(box));
 */
export function Box() {
    const geometry = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Box';

    return mesh;
}

/**
 * 创建沿 Y 轴延伸的胶囊体，半径和中间直段高度均为 1。
 * @returns 命名为 Capsule 的标准材质网格，含两端半球的总高度为 3。
 */
export function Capsule() {
    const geometry = new THREE.CapsuleGeometry(1, 1, 4, 8);
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Capsule';

    return mesh;
}

/**
 * 在 XY 平面上创建半径为 1 的实心圆盘，圆周分为 8 段。
 * @returns 含中心顶点的 Circle 网格。
 */
export function Circle() {
    const geometry = new THREE.CircleGeometry(1, 8, 0, Math.PI * 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Circle';

    return mesh;
}

/**
 * 创建沿 Y 轴的封闭圆柱体，上下底半径和高度均为 1。
 * @returns 周向分为 8 段且包含两个底面的 Cylinder 网格。
 */
export function Cylinder() {
    const geometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false, 0, Math.PI * 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Cylinder';

    return mesh;
}

/**
 * 创建外接球半径为 1 的正十二面体。
 * @returns 使用未细分十二面体几何的 Dodecahedron 网格。
 */
export function Dodecahedron() {
    const geometry = new THREE.DodecahedronGeometry(1, 0);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Dodecahedron';

    return mesh;
}

/**
 * 创建由 20 个正三角形组成的正二十面体。
 * @returns 外接球半径为 1、细分级别为 0 的 Icosahedron 网格。
 */
export function Icosahedron() {
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Icosahedron';

    return mesh;
}

/**
 * 将默认折线轮廓绕 Y 轴旋转一周，形成底面相接的双锥。
 * @returns 采用双面标准材质与 LatheGeometry 的 DoubleCone 网格。
 */
export function DoubleCone() {
    const geometry = new THREE.LatheGeometry();
    const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({side: THREE.DoubleSide})
    );
    mesh.name = 'DoubleCone';

    return mesh;
}

/**
 * 创建外接球半径为 1 的正八面体。
 * @returns 保留 8 个原始三角面的 Octahedron 网格。
 */
export function Octahedron() {
    const geometry = new THREE.OctahedronGeometry(1, 0);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Octahedron';

    return mesh;
}

/**
 * 创建位于 XY 平面、以原点为中心的单位正方形。
 * @returns 正面朝向局部正 Z 轴的 Plane 网格。
 */
export function Plane() {
    const geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Plane';

    return mesh;
}

/**
 * 在 XY 平面创建内半径 0.5、外半径 1 的平面圆环。
 * @returns 周向分为 8 段的 Ring 网格。
 */
export function Ring() {
    const geometry = new THREE.RingGeometry(0.5, 1, 8, 1, 0, Math.PI * 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Ring';

    return mesh;
}

/**
 * 创建半径为 1 的完整球面，经向分为 32 段，纬向分为 16 段。
 * @returns 球心位于局部原点的 Sphere 网格。
 */
export function Sphere() {
    const geometry = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Sphere';

    return mesh;
}

/**
 * 创建随相机朝向显示的精灵。
 * @returns 名为 Sprite 的对象，使用尚未指定贴图的独立精灵材质。
 */
export function Sprite() {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
    sprite.name = 'Sprite';

    return sprite;
}

/**
 * 创建外接球半径为 1 的正四面体。
 * @returns 由 4 个三角面组成的 Tetrahedron 网格。
 */
export function Tetrahedron() {
    const geometry = new THREE.TetrahedronGeometry(1, 0);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Tetrahedron';

    return mesh;
}

/**
 * 创建绕 Z 轴闭合的圆环体，中心线半径为 1，管半径为 0.4。
 * @returns 管截面分为 8 段、沿环分为 6 段的 Torus 网格。
 */
export function Torus() {
    const geometry = new THREE.TorusGeometry(1, 0.4, 8, 6, Math.PI * 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Torus';

    return mesh;
}

/**
 * 按绕数 p=2、q=3 创建三叶结管面。
 * @returns 沿结线分为 64 段、管半径为 0.4 的 TorusKnot 网格。
 */
export function TorusKnot() {
    const geometry = new THREE.TorusKnotGeometry(1, 0.4, 64, 8, 2, 3);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'TorusKnot';

    return mesh;
}

/**
 * 沿预设的四控制点 Catmull-Rom 曲线创建半径为 1 的管道。
 * @returns 路径两端不相连、沿曲线分为 64 段的 Tube 网格。
 */
export function Tube() {
    const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(2, 2, -2),
        new THREE.Vector3(2, -2, -0.6666666666666667),
        new THREE.Vector3(-2, -2, 0.6666666666666667),
        new THREE.Vector3(-2, 2, 2),
    ]);

    const geometry = new THREE.TubeGeometry(path, 64, 1, 8, false);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'Tube';

    return mesh;
}

/**
 * 创建带壶底、壶盖和壶身的茶壶，使用 Blinn 比例，保留默认壶盖尺寸。
 * @returns 尺寸参数为 2、每块曲面每边细分 10 段的 Teapot 网格。
 */
export function Teapot() {
    let size = 2;
    let segments = 10;
    let bottom = true;
    let lid = true;
    let body = true;
    let fitLid = false;
    let blinn = 1;

    let material = new THREE.MeshStandardMaterial();

    // @ts-ignore
    let geometry = new TeapotGeometry(size, segments, bottom, lid, body, fitLid, blinn);
    let mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Teapot';

    return mesh;
}

/**
 * 创建均匀照亮场景中受光材质的白色环境光。
 * @returns 尚未加入场景的 AmbientLight。
 */
export function AmbientLight() {
    const color = 0xffffff;

    const light = new THREE.AmbientLight(color);
    light.name = 'AmbientLight';

    return light;
}

/**
 * 在 (5, 10, 7.5) 创建强度为 1、指向默认目标的白色平行光。
 * @returns 带独立 target 的 DirectionalLight。若需移动目标，调用方应将 target 也加入场景。
 */
export function DirectionalLight() {
    const color = 0xffffff;
    const intensity = 1;

    const light = new THREE.DirectionalLight(color, intensity);
    light.name = 'DirectionalLight';
    light.target.name = 'DirectionalLight Target';

    light.position.set(5, 10, 7.5);

    return light;
}

/**
 * 创建天空色为 #00aaff、地面色为 #ffaa00 的半球光。
 * @returns 位于 (0, 10, 0)、强度为 1 的 HemisphereLight。
 */
export function HemisphereLight() {
    const skyColor = 0x00aaff;
    const groundColor = 0xffaa00;
    const intensity = 1;

    const light = new THREE.HemisphereLight(skyColor, groundColor, intensity);
    light.name = 'HemisphereLight';

    light.position.set(0, 10, 0);

    return light;
}

/**
 * 在局部原点创建强度为 1 的白色点光源。
 * @returns 距离参数为 0 的 PointLight，未设置光照距离上限。
 */
export function PointLight() {
    const color = 0xffffff;
    const intensity = 1;
    const distance = 0;

    const light = new THREE.PointLight(color, intensity, distance);
    light.name = 'PointLight';

    return light;
}

/**
 * 在 (5, 10, 7.5) 创建白色聚光灯，光锥半角为 π/10 弧度，半影比例为 0。
 * @returns 强度为 1 的 SpotLight，照射方向由其 target 决定。
 */
export function Spotlight() {
    const color = 0xffffff;
    const intensity = 1;
    const distance = 0;
    const angle = Math.PI * 0.1;
    const penumbra = 0;

    const light = new THREE.SpotLight(color, intensity, distance, angle, penumbra);
    light.name = 'SpotLight';
    light.target.name = 'SpotLight Target';

    light.position.set(5, 10, 7.5);

    return light;
}

/*******************************************相机********************************************************/

/**
 * 按创建时 App.camera 的宽高比设置正交视锥的左右边界。
 * @returns 新的 OrthographicCamera。后续改变视口宽高比时需另行调整视锥。
 */
export function OrthographicCamera() {
    const aspect = App.camera.aspect;
    const camera = new THREE.OrthographicCamera(-aspect, aspect);
    camera.name = 'OrthographicCamera';

    return camera;
}

/**
 * 使用 Three.js 默认透视参数创建独立相机。
 * @returns 名为 PerspectiveCamera 的相机，当前视口仍使用原相机。
 */
export function PerspectiveCamera() {
    const camera = new THREE.PerspectiveCamera();
    camera.name = 'PerspectiveCamera';

    return camera;
}
