import { writable } from "svelte/store";
import {
	ensureRepository,
	getRepositoryState,
	type RepoState,
} from "$lib/git-client";

const INITIAL_STATE: RepoState = {
	vaultPath: "",
	branch: "main",
	initialized: false,
	files: [],
	changes: [],
	changedCount: 0,
	stagedCount: 0,
};

export const repoState = writable<RepoState>(INITIAL_STATE);
export const repoLoading = writable(false);
export const repoError = writable<string | null>(null);

export async function bootstrapRepoState(vaultPath?: string) {
	repoLoading.set(true);
	repoError.set(null);

	try {
		await ensureRepository(vaultPath);
		const state = await getRepositoryState(vaultPath);
		repoState.set(state);
	} catch (error) {
		repoError.set(
			error instanceof Error
				? error.message
				: "No se pudo inicializar el repositorio.",
		);
	} finally {
		repoLoading.set(false);
	}
}

export async function refreshRepoState(vaultPath?: string) {
	try {
		const state = await getRepositoryState(vaultPath);
		repoState.set(state);
		repoError.set(null);
	} catch (error) {
		repoError.set(
			error instanceof Error
				? error.message
				: "No se pudo leer el estado de git.",
		);
	}
}
