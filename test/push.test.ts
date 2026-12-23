import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { it } from "node:test";
import { runInNewContext } from "node:vm";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { desktopTickets, message, newKeys, push, pushEndpoint } from "../plugin/push.ts";
import { worker } from "../plugin/push-worker.ts";

it("only accepts HTTPS push providers, not arbitrary subscription URLs", () => {
	for (const host of [
		"web.push.apple.com",
		"fcm.googleapis.com",
		"updates.push.services.mozilla.com",
		"wns2-pn1p.notify.windows.com",
	])
		assert.ok(pushEndpoint(`https://${host}/push/token`));
	for (const url of [
		"broken",
		"https://127.0.0.1/",
		"http://web.push.apple.com/",
		"https://notfcm.googleapis.com/",
		"https://fcm.googleapis.com.invalid/",
		"https://fcm.googleapis.com@localhost/",
		"https://web.push.apple.com:8080/",
	])
		assert.equal(pushEndpoint(url), false);
});

it("encrypts the payload, signs with VAPID, and handles provider failures without following redirects", async (t) => {
	const keys = newKeys();
	const subscription = {
		endpoint: "https://web.push.apple.com/example",
		keys: { auth: randomBytes(16).toString("base64url"), p256dh: newKeys().publicKey },
	};
	const data = message("https://pi.example.test", "question");
	let status = 201;
	const calls: RequestInit[] = [];
	t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
		calls.push(options);
		return new Response(null, { status });
	});
	assert.equal(await push(keys, subscription, data, context), "accepted");
	const [sent] = calls;
	const headers = new Headers(sent.headers);
	assert.match(headers.get("authorization") ?? "", /^vapid t=.+, k=.+/);
	assert.equal(headers.get("content-encoding"), "aes128gcm");
	assert.equal(sent.redirect, "error");
	assert.ok(sent.body instanceof Uint8Array);
	assert.ok(!Buffer.from(sent.body).includes("pi.example.test"));
	status = 410;
	assert.equal(await push(keys, subscription, data, context), "expired");
	status = 503;
	assert.equal(await push(keys, subscription, data, context), "failed");
});

it("binds a one-use desktop handoff to the receiving sign-in and expires it after five minutes", (t) => {
	const tickets = desktopTickets();
	const now = t.mock.method(Date, "now", () => 1000);
	const ticket = tickets.issue("laptop", "question");
	const test = tickets.issue("laptop");
	const old = tickets.issue("laptop", "old");
	assert.equal(tickets.take("phone", ticket), undefined);
	assert.equal(tickets.take("laptop", "question"), undefined);
	assert.equal(tickets.take("laptop", ticket), "question");
	assert.equal(tickets.take("laptop", ticket), undefined);
	assert.equal(tickets.take("laptop", test), "");
	now.mock.mockImplementation(() => 301000);
	assert.equal(tickets.take("laptop", old), undefined);
});

it("uses the same exact, same-origin Inbox link for declarative push and worker clicks", async () => {
	const origin = "https://pi.example.test";
	const data = message(origin, "request-1", "test-ticket");
	assert.equal(data.web_push, 8030);
	assert.equal(
		data.notification.navigate,
		`${origin}/-/~inbox/request-1?app=pi.coding.app&pi-notifications=test-ticket`,
	);
	assert.equal(message(origin, "request-1").notification.navigate, `${origin}/-/~inbox/request-1?app=pi.coding.app`);
	assert.equal(message(origin).notification.navigate, `${origin}/-/~inbox?app=pi.coding.app`);
	const response = await worker();
	assert.equal(response.kind, "bytes");
	const source = new TextDecoder().decode(await response.read(0, response.size));
	const actions: Record<string, (event: object) => void> = {};
	let shown: string | undefined;
	const opened: string[] = [];
	runInNewContext(source, {
		URL,
		self: {
			location: { origin },
			addEventListener: (name: string, fn: (typeof actions)[string]) => {
				actions[name] = fn;
			},
			registration: {
				showNotification: (_title: string, options: { data: string }) => {
					shown = options.data;
				},
			},
			clients: { openWindow: (url: string) => opened.push(url) },
		},
	});
	const waitUntil = () => {};
	actions.push({ data: { json: () => data }, waitUntil });
	for (const url of [shown, "https://elsewhere.test/-/~inbox", `${origin}/settings`])
		actions.notificationclick({ notification: { close: () => {}, data: url }, waitUntil });
	assert.deepEqual(opened, [data.notification.navigate]);
});
