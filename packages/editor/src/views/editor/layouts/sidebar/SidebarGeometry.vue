<script lang="ts" setup>
import {ref, reactive, computed, onMounted, onBeforeUnmount, defineAsyncComponent, type Component} from "vue";
import { VertexNormalsHelper } from 'three/examples/jsm/helpers/VertexNormalsHelper.js';
import {App,Hooks,SetGeometryValueCommand} from '@astral3d/engine';
import {t} from "@/language";
import SidebarGeometryBufferGeometry from "./geometry/Sidebar.Geometry.BufferGeometry.vue";
import SidebarGeometryModifiers from "./geometry/Sidebar.Geometry.Modifiers.vue";

const hasGeometry = ref(false);
const helpersShow = ref(false);
const geometryData = reactive({
  type: "",
  uuid: "",
  name: "",
  bounds: {x: 0, y: 0, z: 0}
})
const panels = import.meta.glob<Component>("./geometry/Sidebar.Geometry.*Geometry.vue", { import: "default" });
const currentParametersComponent = computed(() => {
  const load = panels[`./geometry/Sidebar.Geometry.${geometryData.type}.vue`];
  return load && defineAsyncComponent(load);
});

onMounted(() => {
  build();
  Hooks.useAddSignal("objectSelected", build);
  Hooks.useAddSignal("geometryChanged", build);
})
onBeforeUnmount(() => {
  Hooks.useRemoveSignal("objectSelected", build);
  Hooks.useRemoveSignal("geometryChanged", build);
})

function build() {
  const geometry = App.selected?.geometry;
  if (geometry) {
    hasGeometry.value = true;
    geometryData.type = geometry.type;
    geometryData.uuid = geometry.uuid;
    geometryData.name = geometry.name;

    if (geometry.boundingBox === null) geometry.computeBoundingBox();
    const boundingBox = geometry.boundingBox;
    geometryData.bounds.x = Math.floor((boundingBox.max.x - boundingBox.min.x) * 1000) / 1000;
    geometryData.bounds.y = Math.floor((boundingBox.max.y - boundingBox.min.y) * 1000) / 1000;
    geometryData.bounds.z = Math.floor((boundingBox.max.z - boundingBox.min.z) * 1000) / 1000;

    helpersShow.value = geometry.hasAttribute('normal');
  } else {
    hasGeometry.value = false;
  }
}

const update = (method: string) => {
  const object = App.selected;
  if (object === null) return;

  const call = {
    name: () => {
      App.execute(new SetGeometryValueCommand(object, 'name', geometryData.name));
    },
    vertexNormals: () => {
      if (App.helpers[object.id] === undefined) {
        App.addHelper(object, new VertexNormalsHelper(object));
      } else {
        App.removeHelper(object);
      }
      Hooks.useDispatchSignal("sceneGraphChanged");
    }
  }

  call[method]();
}
</script>

<template>
  <div v-show="hasGeometry">
    <!-- type -->
    <div class="sider-scene-geometry-item">
      <span>{{ t("layout.sider.object.type") }}</span>
      <div>{{ geometryData.type }}</div>
    </div>

    <!-- uuid -->
    <div class="sider-scene-geometry-item">
      <span>{{ t("layout.sider.object.uuid") }}</span>
      <div class="flex items-center">
        <n-tooltip trigger="hover">
          <template #trigger>
            <span class="uuid">{{ geometryData.uuid }}</span>
          </template>
          {{ geometryData.uuid }}
        </n-tooltip>
      </div>
    </div>

    <!-- name -->
    <div class="sider-scene-geometry-item">
      <span>{{ t("layout.sider.object.name") }}</span>
      <div>
        <n-input v-model:value="geometryData.name" type="text" size="small" @update:value="update('name')"/>
      </div>
    </div>

    <n-divider/>

    <!-- Helpers -->
    <div class="sider-scene-geometry-item" v-if="helpersShow">
      <span></span>
      <div>
        <n-button size="small" @click="update('vertexNormals')">
          {{ t("layout.sider.geometry['Afficher normales']") }}
        </n-button>
      </div>
    </div>

    <!-- parameters -->
    <div v-if="hasGeometry">
      <SidebarGeometryModifiers v-if="geometryData.type === 'BufferGeometry'"/>
      <component v-else-if="currentParametersComponent" :is="currentParametersComponent" :key="geometryData.uuid"/>
    </div>

    <!-- buffer geometry -->
    <SidebarGeometryBufferGeometry />

    <n-divider/>

    <!-- bounds -->
    <div class="sider-scene-geometry-item">
      <span>{{ t("layout.sider.geometry.bounds") }}</span>
      <div class="flex flex-col text-12px">
        <span>{{ geometryData.bounds.x }}</span>
        <span>{{ geometryData.bounds.y }}</span>
        <span>{{ geometryData.bounds.z }}</span>
      </div>
    </div>
  </div>

  <n-result v-show="!hasGeometry" status="418" title="Empty" :description="t('prompt[\'No geometric data for the time being\']')" />
</template>

<style lang="less">
.sider-scene-geometry-item {
  display: flex;
  justify-content: space-between;
  margin: 10px 0;
  align-items: center;

  & > span {
    min-width: 80px;
  }

  & > div {
    width: 150px;
    color: rgb(165, 164, 164);
    overflow: hidden;

    .uuid {
      width: 100%;
      white-space: nowrap;
      overflow-x: auto;
      display: inline-block;
    }
  }
}

:deep(.n-divider) {
  margin: 0.3rem 0;
}
</style>
