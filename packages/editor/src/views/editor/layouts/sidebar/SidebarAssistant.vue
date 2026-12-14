<script setup lang="ts">
	import { computed, inject, type Ref, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
	import { useRoute } from "vue-router";
	import { Hooks } from "@astral3d/engine";
	import { useMessage, type ScrollbarInst } from "naive-ui";
	import { Attachment, ChatBot, Erase, SendAltFilled, StopFilled, Cube, Search, Analytics } from "@vicons/carbon";
	import { createAssistant, accepts, checkCount, checkFile, type PendingFile, type AssistantState } from "@astral3d/engine/ai";
	import MarkdownIt from "markdown-it";
	import DOMPurify from "dompurify";
	import { t } from "@/language";

	const props = defineProps<{ active: boolean }>();
	const route = useRoute();
	const sceneInfo = inject<Ref<ISceneInfo>>("sceneInfo");
	const switching = computed(() => !!route.params.id && route.params.id !== sceneInfo?.value.id);
	const notice = useMessage();
	const files = shallowRef<(PendingFile & { preview?: string })[]>([]);
	const draft = ref("");
	const screen = ref(false);
	const assistant = createAssistant({
		onChange(next: AssistantState) {
			state.value = next;
		},
		onSubmitted: releaseFiles,
		onClear() {
			releaseFiles();
			draft.value = "";
			screen.value = false;
		},
	});
	const state = shallowRef(assistant.state);
	const resultPending = computed(() => state.value.retry === "result");
	const showStop = computed(() => state.value.ready && state.value.busy && !draft.value.trim());
	const canSend = computed(() => state.value.ready && !switching.value && !resultPending.value && !!draft.value.trim());
	const accept = computed(() => accepts(state.value.capabilities).join(","));
	const picker = ref<HTMLInputElement>();
	const thread = ref<ScrollbarInst>();
	const input = ref<{ focus: () => void }>();
	const md = new MarkdownIt({ html: false, breaks: true }).disable("image");
	const title = computed(() => t("layout.sider['AI assistant']"));
	const translate = (key: string) => t(`layout.sider.ai["${key}"]`);
	const suggestions = [
		{ title: "Inspect selection", icon: Search },
		{ title: "Measure rendering performance", icon: Analytics },
		{ title: "Create a red cube at the origin", icon: Cube },
	];

	function releaseFiles() {
		files.value.forEach(item => item.preview && URL.revokeObjectURL(item.preview));
		files.value = [];
	}

	function removeFile(index: number) {
		const item = files.value[index];
		if (item.preview) URL.revokeObjectURL(item.preview);
		files.value = files.value.filter(file => file !== item);
	}

	function pick() {
		const field = picker.value!;
		try {
			const cap = state.value.capabilities;
			const added = Array.from(field.files ?? []).map(file => ({ file, mimeType: checkFile(file, cap) }));
			checkCount([...files.value, ...added], screen.value, cap);
			files.value = [
				...files.value,
				...added.map(item => ({ ...item, preview: item.mimeType.startsWith("image/") ? URL.createObjectURL(item.file) : undefined })),
			];
		} catch (e) {
			notice.warning((e as Error).message);
		}
		field.value = "";
	}

	function send(retry = false) {
		const options = { files: files.value.map(item => item.file), screenshot: screen.value };
		if (retry) return assistant.resend(options);
		if (!canSend.value) return;
		const text = draft.value;
		draft.value = "";
		return assistant.send(text, options);
	}

	function render(text: string) {
		return DOMPurify.sanitize(md.render(text), { USE_PROFILES: { html: true }, FORBID_TAGS: ["img", "style", "form"] });
	}

	function toggleScreen(value: boolean) {
		try {
			checkCount(files.value, value, state.value.capabilities);
			screen.value = value;
		} catch (e) {
			notice.warning((e as Error).message);
		}
	}

	function enter(e: KeyboardEvent) {
		if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
		e.preventDefault();
		if (canSend.value) void send();
	}

	function scrollToLatest() {
		if (props.active) thread.value?.scrollTo({ top: Number.MAX_SAFE_INTEGER });
	}

	watch(() => route.params.id, assistant.clear, { flush: "sync" });
	onBeforeUnmount(assistant.dispose);
	watch([() => props.active, () => !!state.value.error], ([active, alert]) => Hooks.useDispatchSignal("assistantStateChanged", active, alert), {
		immediate: true,
	});
	watch(
		() => props.active,
		async visible => {
			if (!visible || state.value.busy || state.value.error) return;
			await assistant.connect();
			if (!state.value.capabilities?.visualInputSupported) screen.value = false;
			await nextTick();
			if (props.active) input.value?.focus();
		},
		{ immediate: true }
	);
	watch([() => props.active, state], scrollToLatest, { flush: "post" });
</script>

<template>
	<section class="ai-panel h-full min-w-0 flex flex-col" :aria-label="title" @keydown.stop @keyup.stop>
		<header class="flex items-center justify-between px-3 py-2">
			<h4>{{ title }}</h4>
			<n-button
				v-if="state.ready"
				quaternary
				size="small"
				:title="translate('Clear conversation')"
				:aria-label="translate('Clear conversation')"
				@click="assistant.clear"
			>
				<template #icon>
					<n-icon><Erase /></n-icon>
				</template>
			</n-button>
		</header>
		<n-scrollbar ref="thread" role="log" @resize="scrollToLatest" class="min-h-0 flex-1" content-class="min-w-0 flex flex-col gap-3 p-3">
			<div v-if="state.ready && !state.messages.length" class="flex flex-col gap-2">
				<n-empty class="mt-10 mb-3" :description="translate('Work with your scene')">
					<template #icon>
						<n-icon><ChatBot /></n-icon>
					</template>
				</n-empty>
				<n-button
					v-for="item of suggestions"
					:key="item.title"
					secondary
					block
					class="!justify-start"
					size="small"
					@click="
						draft = translate(item.title);
						input?.focus();
					"
				>
					<template #icon><n-icon :component="item.icon" /></template>
					<n-ellipsis>{{ translate(item.title) }}</n-ellipsis>
				</n-button>
			</div>
			<article v-for="(message, index) of state.messages" :key="index" class="min-w-0 break-words" :class="message.role">
				<n-card v-if="message.role === 'user'" size="small" embedded class="ml-auto !w-fit max-w-90%" content-class="!py-2 !px-3 whitespace-pre-wrap">
					{{ message.text }}
					<n-text v-if="message.status" depth="3" class="block text-xs">{{ translate(message.status) }}</n-text>
					<n-text v-for="(name, i) of message.files" :key="i" depth="3" class="block text-xs">
						{{ name === "viewport" ? translate("Viewport screenshot") : name }}
					</n-text>
				</n-card>
				<div v-else v-memo="[message.text]" class="markdown overflow-x-auto leading-relaxed" v-html="render(message.text)" />
			</article>
		</n-scrollbar>

		<footer class="flex shrink-0 flex-col gap-2 max-h-65% overflow-auto p-3">
			<div class="flex items-center gap-2 text-12px" role="status">
				<n-spin v-if="state.busy" :size="13" />
				<n-text :type="state.error ? 'error' : 'default'">{{ translate(state.phase) }}</n-text>
			</div>
			<n-text v-if="switching" depth="2">{{ translate("Waiting for scene") }}</n-text>
			<n-text v-if="state.ready && !state.capabilities" type="warning" class="text-xs">
				{{ translate("Capabilities unavailable, text only") }}
			</n-text>
			<n-alert v-if="state.error" type="error" role="alert" :show-icon="false">{{ state.error }}</n-alert>
			<n-button v-if="!state.ready && !state.busy" size="small" @click="assistant.connect()">{{ translate("Retry connection") }}</n-button>
			<n-button v-if="state.ready && state.retry && !state.busy" size="small" @click="send(true)">
				{{ translate(resultPending ? "Resend results" : "Retry message") }}
			</n-button>
			<div v-if="files.length" class="flex gap-2 flex-wrap max-h-22 overflow-y-auto">
				<n-tag
					v-for="(file, i) of files"
					:key="i"
					class="attachment max-w-full"
					:title="file.file.name"
					closable
					:disabled="switching"
					@close="removeFile(i)"
				>
					<template v-if="file.preview" #avatar>
						<n-avatar :src="file.preview" :size="20" />
					</template>
					<n-ellipsis class="max-w-28">{{ file.file.name }}</n-ellipsis>
				</n-tag>
			</div>
			<n-input
				ref="input"
				v-model:value="draft"
				type="textarea"
				:placeholder="translate('Ask about this scene or describe an edit')"
				:autosize="{ minRows: 2, maxRows: 5 }"
				:maxlength="32768"
				:disabled="switching"
				@keydown="enter"
			/>
			<div class="flex items-center gap-1">
				<input v-if="accept" ref="picker" type="file" hidden multiple :accept="accept" @change="pick" />
				<n-button v-if="accept" size="small" circle quaternary :aria-label="translate('Attach files')" @click="picker?.click()">
					<template #icon>
						<n-icon><Attachment /></n-icon>
					</template>
				</n-button>
				<n-checkbox v-if="state.capabilities?.visualInputSupported" size="small" :checked="screen" :disabled="switching" @update:checked="toggleScreen">
					{{ translate("Screenshot") }}
				</n-checkbox>
				<n-button v-if="showStop" class="ml-auto" size="small" @click="assistant.stop">
					<template #icon>
						<n-icon><StopFilled /></n-icon>
					</template>
					{{ translate("Stop") }}
				</n-button>
				<n-button
					v-else
					class="ml-auto"
					size="small"
					type="primary"
					:title="translate('Shift + Enter for a new line')"
					:disabled="!canSend"
					@click="send()"
				>
					<template #icon>
						<n-icon><SendAltFilled /></n-icon>
					</template>
					{{ translate("Send") }}
				</n-button>
			</div>
		</footer>
	</section>
</template>
