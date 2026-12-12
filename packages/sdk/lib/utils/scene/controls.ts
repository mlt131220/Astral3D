import {Object3D,Box3,Sphere,Vector3} from "three";
import CameraControls from "camera-controls";

function getObjectBox3(object:Object3D){
    const box3 = new Box3();
    box3.setFromObject(object);

    if(box3.isEmpty()){
        box3.set(new Vector3(object.position.x-1, object.position.y-1, object.position.z-1), new Vector3(object.position.x+1, object.position.y+1, object.position.z+1));
    }

    return box3;
}

/**
 * 调整相机使对象及其后代的包围盒进入视野。空包围盒按对象位置周围边长为 2 的立方体处理。
 * @param object - 要聚焦的对象。
 * @param controls - 负责调整相机的控制器。
 * @param enableTransition - 是否平滑过渡，默认为 true。
 * @returns 控制器完成取景时兑现的 Promise。
 */
export function focusObject(object:Object3D,controls:CameraControls,enableTransition: boolean = true){
    const box3 = getObjectBox3(object);

    return controls.fitToBox(box3,enableTransition);
}

/**
 * 保持视线方向，将相机对准对象包围盒的中心。原视线长度接近零时从正 Z 轴看向中心。
 * @param object - 用于计算包围盒外接球的对象。
 * @param controls - 读取当前视线并设置新视点的控制器。
 * @param distance - 相机到球面的距离，单位为场景单位，负值按 0 处理。相机距球心至少 0.01。
 * @param enableTransition - 是否平滑过渡，默认为 true。
 * @returns 控制器完成视点调整时兑现的 Promise。
 */
export function focusObjectByDistance(object:Object3D,controls:CameraControls,distance:number,enableTransition: boolean = true){
    const box3 = getObjectBox3(object);
    const sphere = box3.getBoundingSphere(new Sphere());

    const center = sphere.center.clone();
    const radius = Number.isFinite(sphere.radius) ? sphere.radius : 1;
    const toSurfaceDistance = Math.max(distance, 0);
    const toCenterDistance = Math.max(radius + toSurfaceDistance, 0.01);

    const currentPosition = controls.getPosition(new Vector3());
    const currentTarget = controls.getTarget(new Vector3());
    const direction = currentPosition.sub(currentTarget);
    if(direction.lengthSq() < 1e-6){
        direction.set(0, 0, 1);
    }
    direction.normalize();

    const nextPosition = center.clone().addScaledVector(direction, toCenterDistance);

    return controls.setLookAt(
        nextPosition.x,
        nextPosition.y,
        nextPosition.z,
        center.x,
        center.y,
        center.z,
        enableTransition
    );
}
