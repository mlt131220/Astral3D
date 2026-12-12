import * as THREE from 'three';
import System, * as Particle from '@/core/libs/three-nebula';
import { useAddSignal, useDispatchSignal, useRemoveSignal } from "@/hooks";
import * as BasicObject3D from "@/core/built-in/assets/BasicObject3D";
import ParticleEmitter from "@/core/objects/ParticleEmitter";
import { isParticleObject } from "@/utils";
import Viewer from "../Viewer";
import App from "@/core/app/App";
import Preview from "@/core/preview/Preview.ts";

let _objectRemovedFn, _objectAddedFn, _bodyChangedFn,_addEmitterFn,_emitterAdd2Fn;

/** 在视口或预览场景中分别管理精灵和网格粒子，点粒子由网格系统更新。 */
class ParticleSystem {
  private viewer: Viewer | Preview;

  // 存储所有粒子的组
  particlesGroup: THREE.Group;

  spriteRenderer: Particle.SpriteRenderer;
  meshRenderer: Particle.MeshRenderer;
  spriteSystem: System;
  meshSystem: System;

  /**
   * 点粒子的共享原型，创建或切换到点粒子时克隆此对象。
   */
  static PointBody: THREE.Points = (function () {
    const geometry = new THREE.BufferGeometry();
    const vertices = new Float32Array([0, 0, 0]);
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    const material = new THREE.PointsMaterial({ size: 0.1, color: 0xff0000 });

    return new THREE.Points(geometry, material);
  })();

  /**
   * 按发射器对象的 UUID 缓存粒子使用的精灵或网格，各视口共享此映射。
   */
  static Body3DMap: Map<string, THREE.Sprite | THREE.Mesh> = new Map();

  /**
   * 向场景添加不在场景树中显示的粒子组，分别创建两套渲染器和粒子系统并订阅事件。
   * @param viewer - 承载粒子组的主视口或预览视口。
   */
  constructor(viewer:Viewer | Preview) {
    this.viewer = viewer;

    this.particlesGroup = new THREE.Group();
    this.particlesGroup.name = 'astral-particles-group';
    // 不在场景树中显示此组
    this.particlesGroup.ignore = true;
    this.viewer.scene.add(this.particlesGroup);

    this.spriteSystem = new System();
    this.spriteSystem.name = 'spriteSystem';
    this.meshSystem = new System();
    this.meshSystem.name = 'meshSystem';
    this.spriteRenderer = new Particle.SpriteRenderer(this.particlesGroup, THREE);
    this.meshRenderer = new Particle.MeshRenderer(this.particlesGroup, THREE);
    this.spriteSystem.addRenderer(this.spriteRenderer);
    this.meshSystem.addRenderer(this.meshRenderer);

    this.initEvent();
  }

  /**
   * 判断当前视口是否有粒子需要逐帧更新。
   * @returns 任一粒子系统含有发射器时为 `true`。
   */
  get needsUpdate() {
    return this.spriteSystem.emitters.length > 0 || this.meshSystem.emitters.length > 0;
  }

  /** 订阅对象增删、粒子外观变更和发射器添加信号，并监听两个粒子系统的发射器添加事件。 */
  initEvent(){
    _objectRemovedFn = this.handleObjectRemoved.bind(this);
    useAddSignal("objectRemoved", _objectRemovedFn);
    _objectAddedFn = this.handleObjectAdded.bind(this);
    useAddSignal("objectAdded", _objectAddedFn);
    _bodyChangedFn = this.handleParticleBodyChanged.bind(this);
    useAddSignal("particleBodyChanged", _bodyChangedFn);
    _emitterAdd2Fn = this.handleEmitterAdd.bind(this);
    useAddSignal("emitterAdd2ParticleSystem", _emitterAdd2Fn);

    _addEmitterFn = this.handleAddEmitter.bind(this);
    this.spriteSystem.eventDispatcher.addEventListener('EMITTER_ADDED', _addEmitterFn)
    this.meshSystem.eventDispatcher.addEventListener('EMITTER_ADDED', _addEmitterFn)
  }

  /**
   * 将粒子系统的添加事件转发为 `particleSystemAddEmitter` 信号。
   * @param emitter - 已加入粒子系统的发射器。
   */
  handleAddEmitter(emitter: Particle.Emitter){
    useDispatchSignal('particleSystemAddEmitter', emitter);
  }

  /**
   * 从粒子系统移除发射器，释放粒子对象，并将序列化数据写回 `object.emitter` 供重新添加时恢复。
   * @param object - 从场景移除的对象，忽略非粒子对象和缺少发射器的对象。
   */
  handleObjectRemoved(object) {
    if (!object || object.type !== "Particle") return;

    if (!object.emitter) return;

    const emitterJSON = object.toJSON().object.emitter;

    if (this.spriteSystem.emitters.includes(object.emitter)) {
      this.spriteSystem.removeEmitter(object.emitter);
    } else {
      this.meshSystem.removeEmitter(object.emitter);
    }

    object.dispose();

    object.emitter = emitterJSON;
  }

  /**
   * 对重新加入场景且尚未挂接粒子系统的粒子对象，恢复发射器并重新绑定选取事件。
   * @param object - 加入场景的对象，例如重做添加命令时恢复的粒子对象。
   */
  handleObjectAdded(object) {
    if (!isParticleObject(object)) return;

    if (object.emitter.parent) return;

    object.emitter = ParticleEmitter.fromJSON({
      uuid: object.uuid,
      type: object.type,
      name: object.name,
      emitter: object.emitter,
      children: []
    }).emitter;
    // 重新初始化事件，不然粒子无法选中
    object.initEvent();
  }

  /**
   * 更新当前选中发射器的 Body 初始化器，替换外观时将发射器移入对应的粒子系统。
   * 缺少外观资源、配置或选中的粒子发射器时直接返回，不调用完成回调。
   * @param data - 外观与启用状态配置。替换外观时就地写入精灵 UUID，网格和点则写入 `null`。
   * @param object3D - 精灵贴图、网格实例或基础物体名称。未知名称回退到立方体，点粒子使用共享原型的克隆。
   * @param isObjectChange - 是否替换外观对象，默认 `false`，已有初始化器时仅更新启用状态。
   * @param done - 更新成功后同步接收配置的回调，默认不执行额外操作。
   */
  handleParticleBodyChanged(data: IParticle.Config['init']['body'], object3D: THREE.Texture | string | THREE.Mesh, isObjectChange = false, done = (_data: IParticle.Config['init']['body']) => {}) {
    if (!object3D || !data?.body) return;

    const selected = App.selected;
    if (!selected || !(selected instanceof ParticleEmitter)) return;

    const setBody3D = (body3D: THREE.Sprite | THREE.Mesh) => {
      // if (ParticleSystem.Body3DMap.has(selected.uuid)) {
      //   const oldBody3D = ParticleSystem.Body3DMap.get(selected.uuid);
      //   if (oldBody3D && oldBody3D !== body3D) {
      //       if (oldBody3D.material) {
      //           if (Array.isArray(oldBody3D.material)) {
      //               oldBody3D.material.forEach(m => m.dispose());
      //           } else {
      //               oldBody3D.material.dispose();
      //           }
      //       }
      //       oldBody3D.removeFromParent();
      //   }
      //   ParticleSystem.Body3DMap.delete(selected.uuid);
      // }

      ParticleSystem.Body3DMap.set(selected.uuid, body3D);
    }

    const emitter = selected.emitter as Particle.Emitter;
    const initializer = emitter.initializers.find((item) => item.type === "Body");
    // 如果body内的对象未变更直接修改基础属性并返回
    if (initializer && !isObjectChange){
      initializer.isEnabled = data.isEnabled;
      done(data);
      return;
    }

    if (this.spriteSystem.emitters.includes(emitter)) {
      this.spriteSystem.removeEmitter(emitter);
    } else {
      this.meshSystem.removeEmitter(emitter);
    }

    // 不重新实例化，直接更新初始化器的body属性
    if (!initializer) {
      switch (data.body.type) {
        case "Sprite":
          console.log(111);
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: object3D as THREE.Texture,
            color: 0xffffff,
            //blending: THREE.AdditiveBlending,
            //fog: true,
          }));
          emitter.addInitializer(new Particle.Body(sprite, null, null, data.isEnabled));
          setBody3D(sprite);

          this.spriteSystem.addEmitter(emitter);

          done(Object.assign(data, { uuid: sprite.uuid }));
          break;
        case "Mesh":
          let mesh: THREE.Mesh;
          if (typeof object3D === "string") {
            // 首字母需要大写
            const _objectMethod = object3D.charAt(0).toUpperCase() + object3D.slice(1);
            if (BasicObject3D[_objectMethod]) {
              mesh = BasicObject3D[_objectMethod]();
            } else {
              mesh = BasicObject3D.Box();
            }
          } else {
            mesh = object3D as THREE.Mesh;
          }

          emitter.addInitializer(new Particle.Body(mesh, null, null, data.isEnabled));
          setBody3D(mesh);

          this.meshSystem.addEmitter(emitter);

          done(Object.assign(data, { uuid: null }));
          break;
        case "Point":
          emitter.addInitializer(new Particle.Body(ParticleSystem.PointBody.clone(), null, null, data.isEnabled));

          this.meshSystem.addEmitter(emitter);
          done(Object.assign(data, { uuid: null }));
          break;
      }
    } else {
      switch (data.body.type) {
        case "Sprite":
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: object3D as THREE.Texture,
            color: 0xffffff,
            //blending: THREE.AdditiveBlending,
            //fog: true,
          }));
          initializer.body.items = [sprite];
          setBody3D(sprite);

          this.spriteSystem.addEmitter(emitter);

          done(Object.assign(data, { uuid: sprite.uuid }));
          break;
        case "Mesh":
          let mesh: THREE.Mesh;
          if (typeof object3D === "string") {
            // 首字母需要大写
            const _objectMethod = object3D.charAt(0).toUpperCase() + object3D.slice(1);
            if (BasicObject3D[_objectMethod]) {
              mesh = BasicObject3D[_objectMethod]();
            } else {
              mesh = BasicObject3D.Box();
            }
          } else {
            mesh = object3D as THREE.Mesh;
          }

          initializer.body.items = [mesh];
          setBody3D(mesh);

          this.meshSystem.addEmitter(emitter);

          done(Object.assign(data, { uuid: null }));
          break;
        case "Point":
          initializer.body.items = [ParticleSystem.PointBody.clone()];

          this.meshSystem.addEmitter(emitter);
          done(Object.assign(data, { uuid: null }));
          break;
      }
    }
  }

  /**
   * 将发射器注册到指定粒子系统。
   * @param emitter - 待添加的发射器。
   * @param system - 目标系统属性名，默认 `spriteSystem`，网格和点使用 `meshSystem`。
   */
  handleEmitterAdd(emitter:Particle.Emitter,system = "spriteSystem"){
    this[system].addEmitter(emitter);
  }

  /**
   * 推进含有发射器的精灵和网格粒子系统。
   * @param delta - 距上次更新经过的秒数。
   */
  update(delta: number) {
    if (this.spriteSystem.emitters.length > 0) {
      this.spriteSystem.update(delta);
    }
    if (this.meshSystem.emitters.length > 0) {
      this.meshSystem.update(delta);
    }
  }

  /** 取消对象移除和外观变更订阅，移除两个系统的发射器添加事件监听并销毁粒子系统。 */
  dispose() {
    useRemoveSignal("objectRemoved", _objectRemovedFn);
    _objectRemovedFn = null;
    useRemoveSignal("particleBodyChanged", _bodyChangedFn);
    _bodyChangedFn = null;

    this.spriteSystem.eventDispatcher.removeEventListener('EMITTER_ADDED', _addEmitterFn);
    this.meshSystem.eventDispatcher.removeEventListener('EMITTER_ADDED', _addEmitterFn);
    _addEmitterFn = null;

    this.spriteSystem.destroy();
    this.meshSystem.destroy();
  }
}

export {ParticleSystem};
