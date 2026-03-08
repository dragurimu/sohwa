import {
	type CommitHistoryEntry,
	getElectrobunRpc,
	type RepoState,
	type SearchContentMatch,
} from "$lib/electrobun-rpc";

const EMPTY_REPO_STATE: RepoState = {
	vaultPath: "",
	branch: "main",
	initialized: false,
	files: [],
	changes: [],
	changedCount: 0,
	stagedCount: 0,
};

export async function ensureRepository(vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { vaultPath: "", initialized: false };

	return rpc.request.ensureRepo({ vaultPath });
}

export async function getRepositoryState(
	vaultPath?: string,
): Promise<RepoState> {
	const rpc = await getElectrobunRpc();
	if (!rpc) return EMPTY_REPO_STATE;

	return rpc.request.getRepoState({ vaultPath });
}

export async function readVaultFile(path: string, vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { path, content: "" };

	return rpc.request.readFile({ path, vaultPath });
}

export async function writeVaultFile(
	path: string,
	content: string,
	vaultPath?: string,
) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { path };

	return rpc.request.writeFile({ path, content, vaultPath });
}

export async function stageFile(path: string, vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { path, staged: true as const };

	return rpc.request.stageFile({ path, vaultPath });
}

export async function unstageFile(path: string, vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { path, staged: false as const };

	return rpc.request.unstageFile({ path, vaultPath });
}

export async function commitChanges(message: string, vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { oid: "", shortOid: "", message };

	return rpc.request.commit({ message, vaultPath });
}

export async function deleteVaultFile(path: string, vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { path, deleted: true as const };

	return rpc.request.deleteFile({ path, vaultPath });
}

export async function getFileDiff(path: string, vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) {
		return { path, oldContent: "", newContent: "", status: "clean" as const };
	}

	return rpc.request.getFileDiff({ path, vaultPath });
}

export async function stageAll(vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { count: 0 };

	return rpc.request.stageAll({ vaultPath });
}

export async function unstageAll(vaultPath?: string) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { count: 0 };

	return rpc.request.unstageAll({ vaultPath });
}

export async function getCommitHistory(
	vaultPath?: string,
): Promise<CommitHistoryEntry[]> {
	const rpc = await getElectrobunRpc();
	if (!rpc) return [];

	const result = await rpc.request.getHistory({ vaultPath });
	return result.entries;
}

export async function renameFile(
	fromPath: string,
	toPath: string,
	vaultPath?: string,
) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { fromPath, toPath };

	return rpc.request.renameFile({ fromPath, toPath, vaultPath });
}

export async function getFileAtCommit(
	path: string,
	oid: string,
	vaultPath?: string,
) {
	const rpc = await getElectrobunRpc();
	if (!rpc) return { path, oid, content: "" };

	return rpc.request.getFileAtCommit({ path, oid, vaultPath });
}

export async function searchContent(
	query: string,
	vaultPath?: string,
): Promise<SearchContentMatch[]> {
	const rpc = await getElectrobunRpc();
	if (!rpc) return [];

	const result = await rpc.request.searchContent({
		query,
		vaultPath,
		limit: 60,
	});
	return result.matches;
}

export type { RepoState };
