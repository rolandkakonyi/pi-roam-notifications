import { generateKeyPairSync, randomUUID } from "node:crypto";
import { buildPushPayload } from "@block65/webcrypto-web-push";
import type { Context, Static } from "@earendil-works/pi-roam/v1";
import type { Subscription } from "./contract.ts";

export function newKeys() {
	const { x, y, d } = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" });
	if (!x || !y || !d) throw new Error("Could not generate Web Push keys.");
	const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]);
	return { publicKey: publicKey.toString("base64url"), privateKey: d };
}

// A subscription is page input, not permission for the server to POST to an arbitrary URL.
export function pushEndpoint(endpoint: string) {
	if (!URL.canParse(endpoint)) return false;
	const url = new URL(endpoint);
	return (
		url.protocol === "https:" &&
		!url.port &&
		!url.username &&
		!url.password &&
		!url.hash &&
		["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com", "notify.windows.com"].some(
			(host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
		)
	);
}

// An ordinary Inbox URL must never be enough to bring the server Mac to the foreground.
export function desktopTickets() {
	const tickets = new Map<string, { signIn: string; request: string; expires: number }>();
	return {
		issue(signIn: string, request = "") {
			const now = Date.now();
			for (const [id, entry] of tickets) if (entry.expires <= now) tickets.delete(id);
			const ticket = randomUUID();
			tickets.set(ticket, { signIn, request, expires: now + 300000 });
			return ticket;
		},
		take(signIn: string, ticket: string) {
			const entry = tickets.get(ticket);
			if (!entry || entry.signIn !== signIn) return;
			tickets.delete(ticket);
			if (entry.expires > Date.now()) return entry.request;
		},
	};
}

export function message(origin: string, request?: string, ticket?: string) {
	const detail = request ? `/${encodeURIComponent(request)}` : "";
	return {
		web_push: 8030,
		notification: {
			title: request ? "Pi Roam · Request waiting" : "Pi Roam · Notifications enabled",
			body: request ? "Open the request in your Inbox." : "Open your Inbox.",
			navigate: `${origin}/-/~inbox${detail}?app=pi.coding.app${ticket ? `&pi-notifications=${ticket}` : ""}`,
		},
	};
}

export async function push(
	keys: ReturnType<typeof newKeys>,
	subscription: Static<typeof Subscription>,
	data: ReturnType<typeof message>,
	ctx: Context,
) {
	if (!pushEndpoint(subscription.endpoint)) return "expired";
	try {
		const payload = await buildPushPayload(
			{ data, options: { ttl: 300, urgency: "high" } },
			{ ...subscription, expirationTime: null },
			// The VAPID subject is visible to the provider. Don't send the private Pi address.
			{
				publicKey: keys.publicKey,
				privateKey: keys.privateKey,
				subject: "https://github.com/rolandkakonyi/pi-roam-notifications",
			},
		);
		const timeout = AbortSignal.timeout(10000);
		const response = await fetch(subscription.endpoint, {
			...payload,
			redirect: "error",
			signal: ctx.abortSignal ? AbortSignal.any([ctx.abortSignal, timeout]) : timeout,
		});
		await response.body?.cancel();
		if (response.status === 404 || response.status === 410) return "expired";
		return response.ok ? "accepted" : "failed";
	} catch {
		ctx.abortSignal?.throwIfAborted();
		// Provider errors can contain the endpoint or key material.
		return "failed";
	}
}
