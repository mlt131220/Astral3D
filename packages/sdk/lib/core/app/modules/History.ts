import type { Object3D } from 'three';
import * as Commands from '@/core/commands/Commands';
import {useSignal} from "@/hooks";
import App from "@/core/app/App";

const {dispatch:useDispathSignal,setActive} = useSignal();

/** 历史栈中的命令记录，既保存撤销和重做操作，也记录反序列化时重新绑定对象所需的数据。 */
interface Undos{
	id:number,
	name?:string,
	updatable:boolean,
	object:Object3D,
	type:string,
	script,
	attributeName:string,
	inMemory:boolean,
	json:string,
	/**
	 * 合并同一目标的后续改动，保留首次执行前的状态。
	 * @param T - 满足历史合并条件的新命令。
	 */
	update:(T)=>void,
	/**
	 * 保存命令自身的恢复数据。
	 * @returns 供历史记录持有的命令快照，具体结构由命令实现决定。
	 */
	toJSON:()=>string,
	/**
	 * 从快照重新绑定命令所需的数据和对象引用。
	 * @param string - 该命令先前保存的快照。
	 */
	fromJSON:(string)=>void,
	/** 将命令涉及的对象恢复到此次编辑之前的状态。 */
	undo:()=>void,
	/** 应用命令保存的改动，首次执行和重做均调用此方法。 */
	execute:()=>void,
}

/** 用撤销栈和重做栈管理编辑命令，通过 historyChanged 通知历史位置变化。 */
class History {
	public undos:Array<Undos>;
	public redos:Array<Undos>;
	protected lastCmdTime:number;
	protected idCounter:number;

	/** 创建空的撤销栈和重做栈，首条新命令的 ID 为 1。 */
	constructor() {
		this.undos = [];
		this.redos = [];
		this.lastCmdTime = Date.now();
		this.idCounter = 0;
	}

	/**
	 * 执行命令并清空重做栈。相邻可更新命令的对象、类型、脚本和属性名均相同时，
	 * 间隔小于 500 毫秒会合并到上一条记录，SetScriptValueCommand 不受此时间限制。
	 * @param cmd - 要执行并记入历史的命令，启用历史序列化时会保存其 JSON 数据。
	 * @param optionalName - 历史记录中显示的名称，传入 undefined 时沿用命令名称。
	 */
	execute( cmd, optionalName ) {
		const lastCmd = this.undos[this.undos.length - 1];
		const timeDifference = Date.now() - this.lastCmdTime;

		const isUpdatableCmd = lastCmd &&
			lastCmd.updatable &&
			cmd.updatable &&
			lastCmd.object === cmd.object &&
			lastCmd.type === cmd.type &&
			lastCmd.script === cmd.script &&
			lastCmd.attributeName === cmd.attributeName;

		if ( isUpdatableCmd && cmd.type === 'SetScriptValueCommand' ) {
			// 当cmd.type为“SetScriptValueCommand”时，将忽略时间差异
			lastCmd.update( cmd );
			cmd = lastCmd;
		} else if ( isUpdatableCmd && timeDifference < 500 ) {
			lastCmd.update( cmd );
			cmd = lastCmd;
		} else {
			// 该命令不可更新，并作为历史记录的新部分添加
			this.undos.push( cmd );
			cmd.id = ++ this.idCounter;
		}

		cmd.name = ( optionalName !== undefined ) ? optionalName : cmd.name;
		cmd.execute();
		cmd.inMemory = true;

		if (App.config.getKey('history')) {
			//在执行后立即序列化cmd，并将json附加到cmd
			cmd.json = cmd.toJSON();
		}

		this.lastCmdTime = Date.now();

		// 清除所有redo命令
		this.redos = [];
		useDispathSignal("historyChanged",cmd);
	}

	/**
	 * 撤销最近执行的命令，并将其压入重做栈。
	 * @returns 本次撤销的命令，没有可撤销的命令时返回 undefined。
	 */
	undo() {
		let cmd:Undos | undefined = undefined;
		if (this.undos.length > 0) {
			cmd = this.undos.pop() as Undos;
			if ( cmd.inMemory === false ) {
				cmd.fromJSON( cmd.json );
			}
		}

		if ( cmd !== undefined ) {
			cmd.undo();
			this.redos.push( cmd );
			useDispathSignal("historyChanged",cmd);
		}
		return cmd;
	}

	/**
	 * 重新执行最近撤销的命令，并将其压入撤销栈。
	 * @returns 本次重做的命令，没有可重做的命令时返回 undefined。
	 */
	redo():Undos |undefined {
		let cmd:Undos |undefined = undefined;
		if ( this.redos.length > 0 ) {
			cmd = this.redos.pop() as Undos;
			if ( cmd.inMemory === false ) {
				cmd.fromJSON( cmd.json );
			}
		}

		if ( cmd !== undefined ) {
			cmd.execute();
			this.undos.push( cmd );
			useDispathSignal( "historyChanged",cmd );
		}

		return cmd;
	}

	/**
	 * 收集两个栈中已有 json 属性的命令数据。
	 * @returns 包含 undos 和 redos 的对象，未启用历史序列化时两者均为空数组。
	 */
	toJSON() {
		const history:{undos?:Array<string>,redos?:Array<string>} = {};
		history.undos = [];
		history.redos = [];
		if (!App.config.getKey('history')) return history;

		//将Undos附加到历史记录
		for ( let i = 0; i < this.undos.length; i ++ ) {
			if (this.undos[ i ].hasOwnProperty( 'json' )) {
				history.undos.push(this.undos[i].json);
			}
		}

		//将Redos附加到历史记录
		for ( let i = 0; i < this.redos.length; i ++ ) {
			if (this.redos[ i ].hasOwnProperty( 'json' )) {
				history.redos.push(this.redos[ i ].json);
			}
		}
		return history;
	}

	/**
	 * 按命令类型创建实例，追加到现有历史栈并更新 ID 计数器，不回放命令。
	 * @param json - 包含 undos 和 redos 数组的历史数据，传入 undefined 时跳过。
	 * @throws 记录中的 type 没有对应的命令构造器时抛出 TypeError。
	 */
	fromJSON( json ) {
		if ( json === undefined ) return;

		for ( let i = 0; i < json.undos.length; i ++ ) {
			const cmdJSON = json.undos[ i ];
			//创建一个类型为"json.type"的新对象
			const cmd = new Commands[cmdJSON.type](App);
			cmd.json = cmdJSON;
			cmd.id = cmdJSON.id;
			cmd.name = cmdJSON.name;
			this.undos.push( cmd );
			//设置最后使用的idCounter
			this.idCounter = ( cmdJSON.id > this.idCounter ) ? cmdJSON.id : this.idCounter; 
		}

		for ( let i = 0; i < json.redos.length; i ++ ) {
			const cmdJSON = json.redos[ i ];
			const cmd = new Commands[cmdJSON.type](App);
			cmd.json = cmdJSON;
			cmd.id = cmdJSON.id;
			cmd.name = cmdJSON.name;
			this.redos.push( cmd );
			this.idCounter = ( cmdJSON.id > this.idCounter ) ? cmdJSON.id : this.idCounter;
		}

		// 选择最后执行的undo命令
		useDispathSignal( "historyChanged",this.undos[ this.undos.length - 1 ] );
	}

	/** 清空两个历史栈并重置 ID 计数器，不撤销已应用到场景的操作。 */
	clear() {
		this.undos = [];
		this.redos = [];
		this.idCounter = 0;

		useDispathSignal("historyChanged");
	}

	/**
	 * 连续撤销或重做以切换到指定历史位置，结束时统一派发场景树和历史变更信号。
	 * @param id - 目标命令 ID，传入 -1 回到执行首条命令之前。
	 */
	goToState( id:number ) {
		setActive("sceneGraphChanged",false);
		setActive("historyChanged",false);

		//下一个弹出的CMD
		let cmd:Undos |undefined = this.undos.length > 0 ? this.undos[ this.undos.length - 1 ] : undefined;
		if ( cmd === undefined || id > cmd.id ) {
			cmd = this.redo();
			while ( cmd !== undefined && id > cmd.id ) {
				cmd = this.redo();
			}
		} else {
			while ( true ) {
				cmd = this.undos[ this.undos.length - 1 ];
				if ( cmd === undefined || id === cmd.id ) break;
				this.undo();
			}
		}

		setActive("sceneGraphChanged",true);
		setActive("historyChanged",true);

		useDispathSignal("sceneGraphChanged");
		useDispathSignal("historyChanged",cmd);
	}

	/**
	 * 撤销后逐条回放命令，补齐缺失的 JSON 数据，再切换到指定历史位置。
	 * 此操作会实际修改场景，不更改应用的 history 配置。
	 * @param id - 回放结束后要恢复的命令 ID，-1 表示初始状态。
	 */
	enableSerialization( id ) {
		/**
		 * 因为可能有命令在 this.undos && this.redos
		 * 没有被.toJSON()序列化的，我们返回
		 */
		this.goToState(-1);

		setActive("sceneGraphChanged",false);
		setActive("historyChanged",false);

		let cmd:Undos |undefined = this.redo();
		while ( cmd !== undefined ) {
			if (!cmd.hasOwnProperty('json')) {
				cmd.json = cmd.toJSON();
			}
			cmd = this.redo();
		}

		setActive("sceneGraphChanged",true);
		setActive("historyChanged",true);

		this.goToState( id );
	}
}

export { History };
