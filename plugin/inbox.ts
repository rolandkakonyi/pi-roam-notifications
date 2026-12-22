import type { RequestId, RequestView } from "@earendil-works/pi-roam/v1";

type Source = Pick<RequestView, "place" | "asker">;

export function notificationBody({ place, asker }: Source): string {
	const path = place.replace(/^Root › /, "");
	const session = asker.endsWith("'s agent") ? asker.slice(0, -"'s agent".length) : undefined;
	const parts = path === "Root" ? [] : path.split(" › ");
	if (session && session !== parts.at(-1)) parts.push(session);
	return (parts.join(" › ") || "Global").replace(/\s+/g, " ").slice(0, 200);
}

// The desktop host resolves the Radius server ID, not the Global workspace ID.
export function inboxURL(relayBase: string | undefined, request?: string): string | undefined {
	if (!relayBase) return;
	const path = new URL(relayBase).pathname;
	const server = /^\/pi\/[^/]+\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.exec(path)?.[1];
	if (!server) return;
	const detail = request ? `/${encodeURIComponent(request)}` : "";
	return `com.earendil.pi-roam://open/${server}/-/~inbox${detail}?app=pi.coding.app`;
}

export async function readInbox<T extends { request: RequestId }>(
	page: (after?: RequestId) => Promise<{ rows: readonly T[]; next?: RequestId }>,
) {
	const pending = new Map<RequestId, T>();
	let after: RequestId | undefined;
	do {
		const { rows, next } = await page(after);
		for (const row of rows) pending.set(row.request, row);
		after = next;
	} while (after !== undefined);
	return pending;
}
