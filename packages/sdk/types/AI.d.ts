export type Phase = "Ready" | "Connecting" | "Generating" | "Stopped" | "Executing" | "Returning results" | "Completed" | "Failed";
export type UserMessage = { role: "user"; text: string; files: string[]; status?: "Queued" | "Not sent" };
type Message = UserMessage | { role: "assistant"; text: string };
export type Job = { message: UserMessage; messageId: string; input: MessageOptions };
export type Retry = { kind: "message"; messageId: string; message: UserMessage; files: string[] } | { kind: "result"; batch: Continuation };

export interface AssistantState {
	phase: Phase;
	messages: Message[];
	ready: boolean;
	busy: boolean;
	error: string;
	capabilities?: Capabilities;
	retry?: Retry["kind"];
}

export interface AssistantOptions {
	/** 同源 AI 接口前缀，默认 /api/ai。 */
	baseUrl?: string;
	/** 状态和流式文本变化时通知宿主，消息仅供读取。 */
	onChange?: (state: AssistantState) => void;
	/** 切换项目、场景或清空会话时释放宿主的临时输入。 */
	onClear?: () => void;
	/** 消息被接收后通知宿主释放附件预览。 */
	onSubmitted?: () => void;
}

export interface MessageOptions {
	files?: File[];
	screenshot?: boolean;
}

export interface PendingFile {
	file: File;
	mimeType: string;
}

export interface Continuation {
	responseId: string;
	results: ToolResult[];
}

export type TurnInput = { messageId: string; message: string; sceneContext: object } | Continuation;

export interface ScriptApi {
	events: Record<string, string[]>;
	injected: string[];
}

export interface ToolDefinition {
	name: string;
	description: string;
	dispatch: "local" | "sdk";
	target: string;
	parameters: Record<string, unknown>;
	defaults: Record<string, unknown>;
	preconditions: string[];
	script?: boolean;
	scriptApi?: ScriptApi;
	sideEffects: string[];
	examples: string[];
	keywords: string[];
	aliases?: string[];
	path?: string;
	apiId?: string;
	enabled: boolean;
	common?: boolean;
	method?: string;
	args?: { name: string; adapter: string }[];
	signature?: string;
	source?: string;
}

export interface ToolOutput {
	success: boolean;
	message: string;
	reason?: string;
	createdRefs?: ResourceRef[];
	updatedRefs?: ResourceRef[];
	affectedNodeIds?: string[];
	materialIds?: string[];
	scriptIds?: string[];
	[key: string]: unknown;
}

export interface ResourceRef {
	id: string;
	name: string;
	type: string;
}

export type Executor = (args: Record<string, any>, signal: AbortSignal, drafts: Map<string, string>) => ToolOutput | Promise<ToolOutput>;

export interface ToolCall {
	name: string;
	responseId: string;
	callId: string;
	manifestVersion: string;
	arguments: Record<string, unknown>;
}

export interface ToolResult {
	callId: string;
	toolName: string;
	output: ToolOutput;
}

export interface InputLimit {
	mode: "input_image" | "input_file" | "text_inline" | "disabled";
	mimeTypes: string[];
	maxCount: number;
	maxBytes: number;
}

export interface Capabilities {
	provider: string;
	chatMode: string;
	visualInputSupported: boolean;
	fileInputSupported: boolean;
	visualInput: InputLimit;
	fileInput: InputLimit;
}

export interface Attachment {
	name: string;
	mimeType: string;
	size: number;
	dataUrl: string;
}

export type Args = Parameters<Executor>[0];
export type Binding = (params: Args, signal: AbortSignal, ...args: any[]) => ReturnType<Executor>;

export interface SdkApi {
	kind: "sdk-api";
	path: string;
	aliases?: string[];
	apiKind: string;
	enabled: false;
	signature: string;
	description: string;
	source: string;
	examples: string[];
	parameters?: { description: string }[];
	returns?: { description: string };
	toolName?: string;
}

export type Entry = SdkApi | ToolDefinition;
