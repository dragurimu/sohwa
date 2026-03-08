import { execFile } from "node:child_process";
import os from "node:os";
import process from "node:process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

type ProcessSample = {
	pid: number;
	name: string;
	cpuValue: number;
	cpuIsPercent: boolean;
	rssMb: number;
};

type MonitorOptions = {
	pid?: number;
	name?: string;
	intervalMs: number;
	watch: boolean;
	maxSamples: number;
};

function parseArgs(argv: string[]): MonitorOptions {
	let pid: number | undefined;
	let name: string | undefined = "Sohwa";
	let intervalMs = 1000;
	let watch = false;
	let maxSamples = 20;

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];

		if (arg === "--pid") {
			const value = Number(argv[i + 1]);
			if (!Number.isFinite(value) || value <= 0) {
				throw new Error("Invalid --pid value.");
			}
			pid = Math.trunc(value);
			i += 1;
			continue;
		}

		if (arg === "--name") {
			const value = argv[i + 1]?.trim();
			if (!value) {
				throw new Error("Invalid --name value.");
			}
			name = value;
			i += 1;
			continue;
		}

		if (arg === "--interval") {
			const value = Number(argv[i + 1]);
			if (!Number.isFinite(value) || value < 300) {
				throw new Error("Invalid --interval value. Use milliseconds >= 300.");
			}
			intervalMs = Math.trunc(value);
			i += 1;
			continue;
		}

		if (arg === "--samples") {
			const value = Number(argv[i + 1]);
			if (!Number.isFinite(value) || value < 1) {
				throw new Error("Invalid --samples value. Use integer >= 1.");
			}
			maxSamples = Math.trunc(value);
			i += 1;
			continue;
		}

		if (arg === "--watch") {
			watch = true;
		}
	}

	return { pid, name, intervalMs, watch, maxSamples };
}

function toMb(bytes: number): number {
	return Number((bytes / (1024 * 1024)).toFixed(2));
}

async function resolvePidFromNameWindows(name: string): Promise<number | null> {
	const escaped = name.replace(/'/g, "''");
	const script = [
		`$p = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like '*${escaped}*' -or $_.MainWindowTitle -like '*${escaped}*' } | Sort-Object StartTime -Descending | Select-Object -First 1`,
		"if ($null -eq $p) { '' } else { $p.Id }",
	].join("\n");

	const { stdout } = await execFileAsync(
		"powershell",
		["-NoProfile", "-Command", script],
		{
			windowsHide: true,
		},
	);

	const parsed = Number(stdout.trim());
	if (!Number.isFinite(parsed) || parsed <= 0) return null;
	return Math.trunc(parsed);
}

async function readSampleWindows(pid: number): Promise<ProcessSample | null> {
	const script = [
		`$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue`,
		"if ($null -eq $p) { '' } else {",
		"  [pscustomobject]@{",
		"    Id = $p.Id;",
		"    Name = $p.ProcessName;",
		"    CpuSeconds = $p.CPU;",
		"    WorkingSet64 = $p.WorkingSet64",
		"  } | ConvertTo-Json -Compress",
		"}",
	].join("\n");

	const { stdout } = await execFileAsync(
		"powershell",
		["-NoProfile", "-Command", script],
		{
			windowsHide: true,
			maxBuffer: 1024 * 1024,
		},
	);

	const raw = stdout.trim();
	if (!raw) return null;

	const parsed = JSON.parse(raw) as {
		Id: number;
		Name: string;
		CpuSeconds: number;
		WorkingSet64: number;
	};

	return {
		pid: parsed.Id,
		name: parsed.Name,
		cpuValue: Number(parsed.CpuSeconds ?? 0),
		cpuIsPercent: false,
		rssMb: toMb(Number(parsed.WorkingSet64 ?? 0)),
	};
}

async function resolvePidFromNameUnix(name: string): Promise<number | null> {
	const { stdout } = await execFileAsync(
		"bash",
		["-lc", `pgrep -n ${JSON.stringify(name)}`],
		{
			maxBuffer: 1024 * 1024,
		},
	);

	const parsed = Number(stdout.trim());
	if (!Number.isFinite(parsed) || parsed <= 0) return null;
	return Math.trunc(parsed);
}

async function readSampleUnix(pid: number): Promise<ProcessSample | null> {
	const { stdout } = await execFileAsync(
		"bash",
		["-lc", `ps -p ${pid} -o pid=,comm=,pcpu=,rss=`],
		{
			maxBuffer: 1024 * 1024,
		},
	);

	const raw = stdout.trim();
	if (!raw) return null;

	const parts = raw.split(/\s+/);
	if (parts.length < 4) return null;

	const parsedPid = Number(parts[0]);
	const name = parts[1];
	const cpuPercent = Number(parts[2]);
	const rssKb = Number(parts[3]);

	if (
		!Number.isFinite(parsedPid) ||
		!Number.isFinite(cpuPercent) ||
		!Number.isFinite(rssKb)
	) {
		return null;
	}

	return {
		pid: parsedPid,
		name,
		cpuValue: cpuPercent,
		cpuIsPercent: true,
		rssMb: toMb(rssKb * 1024),
	};
}

async function readSampleByPlatform(
	pid: number,
): Promise<ProcessSample | null> {
	if (process.platform === "win32") return readSampleWindows(pid);
	return readSampleUnix(pid);
}

async function resolveTargetPid(options: MonitorOptions): Promise<number> {
	if (options.pid) return options.pid;
	if (!options.name) throw new Error("No process target provided.");

	if (process.platform === "win32") {
		const pid = await resolvePidFromNameWindows(options.name);
		if (!pid) throw new Error(`Process not found by name: ${options.name}`);
		return pid;
	}

	const pid = await resolvePidFromNameUnix(options.name);
	if (!pid) throw new Error(`Process not found by name: ${options.name}`);
	return pid;
}

function renderFrame(
	pid: number,
	intervalMs: number,
	sample: ProcessSample,
	cpuPercent: number,
): void {
	const widths = {
		time: 8,
		pid: 6,
		name: 18,
		cpu: 7,
		ram: 8,
	};

	const time = new Date().toTimeString().slice(0, 8);
	const header = [
		"Time".padEnd(widths.time),
		"PID".padEnd(widths.pid),
		"Name".padEnd(widths.name),
		"CPU%".padStart(widths.cpu),
		"RAM(MB)".padStart(widths.ram),
	].join(" | ");

	const row = [
		time.padEnd(widths.time),
		String(sample.pid).padEnd(widths.pid),
		sample.name.slice(0, widths.name).padEnd(widths.name),
		cpuPercent.toFixed(2).padStart(widths.cpu),
		sample.rssMb.toFixed(2).padStart(widths.ram),
	].join(" | ");

	console.clear();
	console.log(`Monitoring process ${pid} every ${intervalMs}ms`);
	console.log("");
	console.log(header);
	console.log("-".repeat(header.length));
	console.log(row);
}

async function main(): Promise<void> {
	const options = parseArgs(process.argv.slice(2));
	const cores = Math.max(1, os.cpus().length);

	let pid = await resolveTargetPid(options);
	let initial = await readSampleByPlatform(pid);

	if (!initial && options.name) {
		const fallbackPid = await resolveTargetPid({ ...options, pid: undefined });
		const fallbackInitial = await readSampleByPlatform(fallbackPid);
		if (fallbackInitial) {
			pid = fallbackPid;
			initial = fallbackInitial;
		}
	}

	if (!initial) {
		throw new Error(
			"Process not found. Try: bun scripts/process-monitor.ts --name Sohwa",
		);
	}

	let previous: ProcessSample = initial;
	let previousAt = Date.now();
	const initialCpu = initial.cpuIsPercent ? initial.cpuValue : 0;
	renderFrame(pid, options.intervalMs, initial, initialCpu);
	let samples = 1;

	if (!options.watch && samples >= options.maxSamples) {
		console.log(`\nDone (${samples}/${options.maxSamples} samples).`);
		return;
	}

	const timer = setInterval(async () => {
		const current = await readSampleByPlatform(pid);
		if (!current) {
			console.log(`Process ${pid} ended.`);
			clearInterval(timer);
			return;
		}

		const now = Date.now();
		const elapsedSeconds = Math.max(0.001, (now - previousAt) / 1000);

		let cpuPercent = current.cpuValue;
		if (!current.cpuIsPercent) {
			const deltaCpuSeconds = Math.max(0, current.cpuValue - previous.cpuValue);
			cpuPercent = Math.min(
				100,
				(deltaCpuSeconds / (elapsedSeconds * cores)) * 100,
			);
		}

		renderFrame(pid, options.intervalMs, current, cpuPercent);
		samples += 1;
		previous = current;
		previousAt = now;

		if (!options.watch && samples >= options.maxSamples) {
			clearInterval(timer);
			console.log(`\nDone (${samples}/${options.maxSamples} samples).`);
		}
	}, options.intervalMs);

	process.on("SIGINT", () => {
		clearInterval(timer);
		console.log("Stopped monitor.");
		process.exit(0);
	});
}

void main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
});
