import { BrowserView, BrowserWindow } from "electrobun/bun";
import git from "isomorphic-git";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

type RepoChange = {
  path: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  deleted: boolean;
};

type RepoState = {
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

type SearchContentMatch = {
  path: string;
  line: number;
  column: number;
  preview: string;
};

type CommitParams = RepoParams & {
  message: string;
  authorName?: string;
  authorEmail?: string;
};

type CommitHistoryEntry = {
  oid: string;
  shortOid: string;
  message: string;
  authorName: string;
  authorEmail: string;
  timestamp: number;
};

type AppRPCSchema = {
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
      setWindowFrame: {
        x: number;
        y: number;
        width: number;
        height: number;
      };
      startWindowResize: { direction: string };
      stopWindowResize: void;
    };
  };
  webview: {
    requests: {};
    messages: {};
  };
};

const DEFAULT_VAULT_PATH = path.join(os.homedir(), "SohwaVault");

function resolveVaultPath(vaultPath?: string) {
  return vaultPath?.trim() || process.env.SOHWA_VAULT_PATH || DEFAULT_VAULT_PATH;
}

async function fileExists(filePath: string) {
  try {
    await fs.promises.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function seedVaultFiles(vaultPath: string) {
  const readmePath = path.join(vaultPath, "README.md");
  const dailyNotesPath = path.join(vaultPath, "daily-notes.md");
  const ideasDirPath = path.join(vaultPath, "ideas");
  const archiveDirPath = path.join(vaultPath, "archive");

  await fs.promises.mkdir(ideasDirPath, { recursive: true });
  await fs.promises.mkdir(archiveDirPath, { recursive: true });

  if (!(await fileExists(readmePath))) {
    await fs.promises.writeFile(
      readmePath,
      "# Sohwa\n\nVault inicial para tu editor markdown git-first.\n",
      "utf8",
    );
  }

  if (!(await fileExists(dailyNotesPath))) {
    await fs.promises.writeFile(
      dailyNotesPath,
      "# Daily notes\n\n- Empieza a escribir aqui.\n",
      "utf8",
    );
  }
}

async function ensureRepo(vaultPath?: string) {
  const dir = resolveVaultPath(vaultPath);
  await fs.promises.mkdir(dir, { recursive: true });

  const gitDir = path.join(dir, ".git");
  let initialized = await fileExists(gitDir);

  if (!initialized) {
    await git.init({ fs, dir, defaultBranch: "main" });
    initialized = true;
    await seedVaultFiles(dir);
  }

  return { vaultPath: dir, initialized };
}

function assertSafeRelativePath(dir: string, relativePath: string) {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "").trim();

  if (!normalized) {
    throw new Error("File path is required.");
  }

  const absolutePath = path.resolve(dir, normalized);
  const relativeFromVault = path.relative(dir, absolutePath);
  const isOutside =
    relativeFromVault.startsWith("..") ||
    path.isAbsolute(relativeFromVault);

  if (isOutside) {
    throw new Error("Invalid file path.");
  }

  return {
    absolutePath,
    relativePath: relativeFromVault.split(path.sep).join("/"),
  };
}

async function listVaultFiles(vaultPath: string) {
  const files: string[] = [];

  async function walk(currentDir: string) {
    const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.name === ".git") continue;

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      const relativePath = path.relative(vaultPath, fullPath).split(path.sep).join("/");
      files.push(relativePath);
    }
  }

  await walk(vaultPath);
  return files.sort((a, b) => a.localeCompare(b));
}

function toRepoChange(filePath: string, head: number, workdir: number, stage: number): RepoChange | null {
  const staged = stage !== head;
  const unstaged = workdir !== stage;
  const untracked = head === 0 && workdir === 2;
  const deleted = head === 1 && workdir === 0;

  if (!staged && !unstaged && !untracked && !deleted) {
    return null;
  }

  return {
    path: filePath,
    staged,
    unstaged,
    untracked,
    deleted,
  };
}

async function getRepoState(vaultPath?: string): Promise<RepoState> {
  const { vaultPath: dir, initialized } = await ensureRepo(vaultPath);
  const currentBranch = await git.currentBranch({ fs, dir, fullname: false });
  const branch = typeof currentBranch === "string" ? currentBranch : "main";
  const files = await listVaultFiles(dir);
  const matrix = await git.statusMatrix({ fs, dir });

  const changes = matrix
    .map(([filePath, head, workdir, stage]) => toRepoChange(filePath, head, workdir, stage))
    .filter((entry): entry is RepoChange => entry !== null)
    .sort((a, b) => a.path.localeCompare(b.path));

  return {
    vaultPath: dir,
    branch,
    initialized,
    files,
    changes,
    changedCount: changes.length,
    stagedCount: changes.filter((change) => change.staged).length,
  };
}

async function readVaultFile(params: ReadFileParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { absolutePath, relativePath } = assertSafeRelativePath(dir, params.path);
  const content = await fs.promises.readFile(absolutePath, "utf8");
  return { path: relativePath, content };
}

async function writeVaultFile(params: WriteFileParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { absolutePath, relativePath } = assertSafeRelativePath(dir, params.path);

  await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.promises.writeFile(absolutePath, params.content, "utf8");

  return { path: relativePath };
}

async function stageVaultFile(params: StageParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { relativePath } = assertSafeRelativePath(dir, params.path);
  await git.add({ fs, dir, filepath: relativePath });
  return { path: relativePath, staged: true as const };
}

async function unstageVaultFile(params: StageParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { relativePath } = assertSafeRelativePath(dir, params.path);
  await git.resetIndex({ fs, dir, filepath: relativePath });
  return { path: relativePath, staged: false as const };
}

async function deleteVaultFile(params: StageParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { absolutePath, relativePath } = assertSafeRelativePath(dir, params.path);

  await fs.promises.rm(absolutePath, { force: true });
  return { path: relativePath, deleted: true as const };
}

async function getVaultFileDiff(params: DiffParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { absolutePath, relativePath } = assertSafeRelativePath(dir, params.path);

  let oldContent = "";
  let newContent = "";

  try {
    const headOid = await git.resolveRef({ fs, dir, ref: "HEAD" });
    const blob = await git.readBlob({ fs, dir, oid: headOid, filepath: relativePath });
    oldContent = Buffer.from(blob.blob).toString("utf8");
  } catch {
    oldContent = "";
  }

  if (await fileExists(absolutePath)) {
    newContent = await fs.promises.readFile(absolutePath, "utf8");
  }

  let status: "added" | "modified" | "deleted" | "untracked" | "clean" = "clean";
  const statusCode = await git.status({ fs, dir, filepath: relativePath }).catch(() => "*absent" as const);

  if (statusCode === "*added") status = "added";
  else if (statusCode === "*deleted") status = "deleted";
  else if (statusCode === "*modified") status = "modified";
  else if (statusCode === "*undeleted") status = "modified";
  else if (statusCode === "*unmodified") status = "clean";
  else if (statusCode === "*absent") status = "untracked";

  if (!oldContent && newContent && status === "clean") status = "untracked";

  return {
    path: relativePath,
    oldContent,
    newContent,
    status,
  };
}

async function stageAllVaultFiles(params: RepoParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const matrix = await git.statusMatrix({ fs, dir });
  let count = 0;

  for (const [filepath, head, workdir] of matrix) {
    if (workdir === 2) {
      await git.add({ fs, dir, filepath });
      count += 1;
      continue;
    }

    if (head === 1 && workdir === 0) {
      await git.remove({ fs, dir, filepath });
      count += 1;
    }
  }

  return { count };
}

async function unstageAllVaultFiles(params: RepoParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const matrix = await git.statusMatrix({ fs, dir });
  let count = 0;

  for (const [filepath, head, _workdir, stage] of matrix) {
    if (stage !== head) {
      await git.resetIndex({ fs, dir, filepath });
      count += 1;
    }
  }

  return { count };
}

async function getCommitHistory(params: RepoParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);

  try {
    const entries = await git.log({ fs, dir, depth: 30 });

    return {
      entries: entries.map((entry) => ({
        oid: entry.oid,
        shortOid: entry.oid.slice(0, 7),
        message: entry.commit.message.split("\n")[0] ?? "",
        authorName: entry.commit.author.name,
        authorEmail: entry.commit.author.email,
        timestamp: entry.commit.author.timestamp,
      })),
    };
  } catch {
    return { entries: [] };
  }
}

async function renameVaultFile(params: RenameFileParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const fromPathData = assertSafeRelativePath(dir, params.fromPath);
  const toPathData = assertSafeRelativePath(dir, params.toPath);

  if (!(await fileExists(fromPathData.absolutePath))) {
    throw new Error("Source file does not exist.");
  }

  await fs.promises.mkdir(path.dirname(toPathData.absolutePath), { recursive: true });
  await fs.promises.rename(fromPathData.absolutePath, toPathData.absolutePath);

  return {
    fromPath: fromPathData.relativePath,
    toPath: toPathData.relativePath,
  };
}

async function getFileAtCommit(params: FileAtCommitParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const { relativePath } = assertSafeRelativePath(dir, params.path);

  try {
    const { blob } = await git.readBlob({ fs, dir, oid: params.oid, filepath: relativePath });
    return {
      path: relativePath,
      oid: params.oid,
      content: Buffer.from(blob).toString("utf8"),
    };
  } catch {
    return {
      path: relativePath,
      oid: params.oid,
      content: "",
    };
  }
}

async function searchVaultContent(params: SearchContentParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const query = params.query.trim();
  const normalizedQuery = query.toLowerCase();
  const limit = Math.max(1, Math.min(params.limit ?? 50, 200));

  if (normalizedQuery.length < 2) {
    return { query, matches: [] as SearchContentMatch[] };
  }

  const files = await listVaultFiles(dir);
  const matches: SearchContentMatch[] = [];

  for (const file of files) {
    if (matches.length >= limit) break;
    if (!file.endsWith(".md") && !file.endsWith(".markdown") && !file.endsWith(".txt")) continue;

    try {
      const { absolutePath } = assertSafeRelativePath(dir, file);
      const content = await fs.promises.readFile(absolutePath, "utf8");
      const lines = content.replace(/\r\n/g, "\n").split("\n");

      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        if (matches.length >= limit) break;
        const line = lines[lineIndex] ?? "";
        const lineLower = line.toLowerCase();
        const column = lineLower.indexOf(normalizedQuery);

        if (column !== -1) {
          matches.push({
            path: file,
            line: lineIndex + 1,
            column: column + 1,
            preview: line.trim() || "(empty)",
          });
        }
      }
    } catch {
      // skip unreadable files
    }
  }

  return { query, matches };
}

async function commitVaultChanges(params: CommitParams) {
  const { vaultPath: dir } = await ensureRepo(params.vaultPath);
  const message = params.message.trim();

  if (!message) {
    throw new Error("Commit message is required.");
  }

  const oid = await git.commit({
    fs,
    dir,
    message,
    author: {
      name: params.authorName?.trim() || "Sohwa User",
      email: params.authorEmail?.trim() || "sohwa@local",
    },
  });

  return {
    oid,
    shortOid: oid.slice(0, 7),
    message,
  };
}

const appUrl = "views://mainview/index.html";
const rpc = BrowserView.defineRPC<AppRPCSchema>({
  handlers: {
    requests: {
      ensureRepo: async (params: RepoParams) => {
        return ensureRepo(params?.vaultPath);
      },
      getRepoState: async (params: RepoParams) => {
        return getRepoState(params?.vaultPath);
      },
      readFile: async (params: ReadFileParams) => {
        return readVaultFile(params);
      },
      writeFile: async (params: WriteFileParams) => {
        return writeVaultFile(params);
      },
      stageFile: async (params: StageParams) => {
        return stageVaultFile(params);
      },
      unstageFile: async (params: StageParams) => {
        return unstageVaultFile(params);
      },
      commit: async (params: CommitParams) => {
        return commitVaultChanges(params);
      },
      deleteFile: async (params: StageParams) => {
        return deleteVaultFile(params);
      },
      getFileDiff: async (params: DiffParams) => {
        return getVaultFileDiff(params);
      },
      stageAll: async (params: RepoParams) => {
        return stageAllVaultFiles(params);
      },
      unstageAll: async (params: RepoParams) => {
        return unstageAllVaultFiles(params);
      },
      getHistory: async (params: RepoParams) => {
        return getCommitHistory(params);
      },
      renameFile: async (params: RenameFileParams) => {
        return renameVaultFile(params);
      },
      getFileAtCommit: async (params: FileAtCommitParams) => {
        return getFileAtCommit(params);
      },
      searchContent: async (params: SearchContentParams) => {
        return searchVaultContent(params);
      },
    },
    messages: {
      closeWindow: () => win.close(),
      minimizeWindow: () => win.minimize(),
      maximizeWindow: () => {
        if (win.isMaximized()) {
          win.unmaximize();
          return;
        }

        win.maximize();
      },
    }
  },
});

const win = new BrowserWindow({
  titleBarStyle: "hiddenInset",
  renderer: "cef",
  sandbox: false,
  frame: {
    height: 800,
    width: 1200,
    x: 0,
    y: 0,
  },
  title: "Sohwa",
  url: appUrl,
  rpc,
});
