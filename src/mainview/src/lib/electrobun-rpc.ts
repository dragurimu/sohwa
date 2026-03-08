export type RepoChange = {
	path: string;
	staged: boolean;
	unstaged: boolean;
	untracked: boolean;
	deleted: boolean;
};

export type RepoState = {
	vaultPath: string;
	branch: string;
	initialized: boolean;
	files: string[];
	changes: RepoChange[];
	changedCount: number;
	stagedCount: number;
};

type RepoParams = {
	vaultPath?: string;
};

type ReadFileParams = RepoParams & {
	path: string;
};

type WriteFileParams = RepoParams & {
	path: string;
	content: string;
};

type StageParams = RepoParams & {
	path: string;
};

type DiffParams = RepoParams & {
	path: string;
};

type RenameFileParams = RepoParams & {
	fromPath: string;
	toPath: string;
};

type FileAtCommitParams = RepoParams & {
	path: string;
	oid: string;
};

type SearchContentParams = RepoParams & {
	query: string;
	limit?: number;
};

type CommitParams = RepoParams & {
	message: string;
	authorName?: string;
	authorEmail?: string;
};

export type CommitHistoryEntry = {
	oid: string;
	shortOid: string;
	message: string;
	authorName: string;
	authorEmail: string;
	timestamp: number;
};

export type SearchContentMatch = {
	path: string;
	line: number;
	column: number;
	preview: string;
};

export type AppRPCSchema = {
	bun: {
		requests: {
			ensureRepo: {
				params: RepoParams;
				response: {
					vaultPath: string;
					initialized: boolean;
				};
			};
			getRepoState: {
				params: RepoParams;
				response: RepoState;
			};
			readFile: {
				params: ReadFileParams;
				response: {
					path: string;
					content: string;
				};
			};
			writeFile: {
				params: WriteFileParams;
				response: {
					path: string;
				};
			};
			stageFile: {
				params: StageParams;
				response: {
					path: string;
					staged: true;
				};
			};
			unstageFile: {
				params: StageParams;
				response: {
					path: string;
					staged: false;
				};
			};
			commit: {
				params: CommitParams;
				response: {
					oid: string;
					shortOid: string;
					message: string;
				};
			};
			deleteFile: {
				params: StageParams;
				response: {
					path: string;
					deleted: true;
				};
			};
			getFileDiff: {
				params: DiffParams;
				response: {
					path: string;
					oldContent: string;
					newContent: string;
					status: "added" | "modified" | "deleted" | "untracked" | "clean";
				};
			};
			stageAll: {
				params: RepoParams;
				response: {
					count: number;
				};
			};
			unstageAll: {
				params: RepoParams;
				response: {
					count: number;
				};
			};
			getHistory: {
				params: RepoParams;
				response: {
					entries: CommitHistoryEntry[];
				};
			};
			renameFile: {
				params: RenameFileParams;
				response: {
					fromPath: string;
					toPath: string;
				};
			};
			getFileAtCommit: {
				params: FileAtCommitParams;
				response: {
					path: string;
					oid: string;
					content: string;
				};
			};
			searchContent: {
				params: SearchContentParams;
				response: {
					query: string;
					matches: SearchContentMatch[];
				};
			};
		};
		messages: {
			closeWindow: void;
			minimizeWindow: void;
			maximizeWindow: void;
		};
	};
	webview: {
		requests: {};
		messages: {};
	};
};

export type AppRPCClient = {
	request: {
		ensureRepo: (
			params: RepoParams,
		) => Promise<{ vaultPath: string; initialized: boolean }>;
		getRepoState: (params: RepoParams) => Promise<RepoState>;
		readFile: (
			params: ReadFileParams,
		) => Promise<{ path: string; content: string }>;
		writeFile: (params: WriteFileParams) => Promise<{ path: string }>;
		stageFile: (params: StageParams) => Promise<{ path: string; staged: true }>;
		unstageFile: (
			params: StageParams,
		) => Promise<{ path: string; staged: false }>;
		commit: (
			params: CommitParams,
		) => Promise<{ oid: string; shortOid: string; message: string }>;
		deleteFile: (
			params: StageParams,
		) => Promise<{ path: string; deleted: true }>;
		getFileDiff: (params: DiffParams) => Promise<{
			path: string;
			oldContent: string;
			newContent: string;
			status: "added" | "modified" | "deleted" | "untracked" | "clean";
		}>;
		stageAll: (params: RepoParams) => Promise<{ count: number }>;
		unstageAll: (params: RepoParams) => Promise<{ count: number }>;
		getHistory: (
			params: RepoParams,
		) => Promise<{ entries: CommitHistoryEntry[] }>;
		renameFile: (
			params: RenameFileParams,
		) => Promise<{ fromPath: string; toPath: string }>;
		getFileAtCommit: (
			params: FileAtCommitParams,
		) => Promise<{ path: string; oid: string; content: string }>;
		searchContent: (
			params: SearchContentParams,
		) => Promise<{ query: string; matches: SearchContentMatch[] }>;
	};
	send: {
		closeWindow: () => void;
		minimizeWindow: () => void;
		maximizeWindow: () => void;
	};
};

let rpcPromise: Promise<AppRPCClient | null> | null = null;

function isElectrobunWindow() {
	return typeof window !== "undefined" && "__electrobunWindowId" in window;
}

async function createRpcClient(): Promise<AppRPCClient | null> {
	if (!isElectrobunWindow()) return null;

	const { Electroview } = await import("electrobun/view");
	const rpc = Electroview.defineRPC<AppRPCSchema>({
		handlers: {
			requests: {},
			messages: {},
		},
	});

	new Electroview({ rpc });
	return rpc as unknown as AppRPCClient;
}

export async function getElectrobunRpc() {
	if (!rpcPromise) {
		rpcPromise = createRpcClient().catch((error) => {
			rpcPromise = null;
			throw error;
		});
	}

	return rpcPromise;
}
