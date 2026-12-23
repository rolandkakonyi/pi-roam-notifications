import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Context, RequestView } from "@earendil-works/pi-roam/v1";
import type { PublicAddress, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { inboxURL, notificationBody } from "./inbox.ts";

const run = promisify(execFile);

const helperPath = (home: string) => join(home, "Applications/Pi Notifications.app/Contents/MacOS/Pi Notifications");

export function macInstalled(home: string) {
	return process.platform === "darwin" && existsSync(helperPath(home));
}

export async function activateDesktop(ctx: Context) {
	try {
		await run("/usr/bin/open", ["-b", "com.earendil.pi-roam"], { signal: ctx.abortSignal, timeout: 5000 });
		return true;
	} catch {
		ctx.abortSignal?.throwIfAborted();
		return false;
	}
}

export async function sendNotification(
	{ home, dataDir }: Pick<ServerRuntime, "home" | "dataDir">,
	addresses: readonly PublicAddress[],
	ctx: Context,
	row?: RequestView,
) {
	if (process.platform !== "darwin") throw new Error("Pi Notifications requires a macOS server.");
	const helper = helperPath(home);
	const relay = addresses.find((address) => address.kind === "relay");
	const url = inboxURL(relay?.base, row?.request);
	const args = row ? ["notify", row.request, "Pi Roam · Request waiting", notificationBody(row)] : ["test"];
	args.push(url ?? join(dataDir, "server.sock"));
	try {
		await run(helper, args, { signal: ctx.abortSignal, timeout: row ? 15000 : 120000 });
		return null;
	} catch {
		ctx.abortSignal?.throwIfAborted();
		// execFile errors include the arguments, including session names.
		throw new Error("Pi Notifications: check helper installation and macOS notification permission.");
	}
}
