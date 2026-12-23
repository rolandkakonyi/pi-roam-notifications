import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PersonId,
	Question,
	until,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, ServerCommands, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { TestNotification, WebPush } from "../plugin/contract.ts";
import { PushStore } from "../plugin/devices.ts";
import { Clicks } from "../plugin/own.ts";
import { newKeys } from "../plugin/push.ts";

const root = fileURLToPath(new URL("../plugin/", import.meta.url));
const mac = { skip: process.platform !== "darwin" };

async function raise(server: TestServer, recipient?: PersonId) {
	return server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const person = recipient ?? (await things.owner({}, ctx));
		return raiseAsServer(
			things,
			Question,
			{
				workspace,
				by: { kind: "manual" },
				to: [person],
				why: "Private reason",
				input: { question: "Private question" },
			},
			ctx,
		);
	}, context);
}

async function recordNotifications(server: TestServer) {
	const helper = join(server.home, "Applications/Pi Notifications.app/Contents/MacOS/Pi Notifications");
	await mkdir(dirname(helper), { recursive: true });
	await writeFile(helper, '#!/bin/sh\nprintf "%s\\n" "$@" >> "$0.log"\n', { mode: 0o755 });
	return async () => (await readFile(`${helper}.log`, "utf8")).trim().split("\n");
}

it("skips the initial backlog and delivers only new owner requests without any page or client", mac, async (t) => {
	const before = await testServer({}, context);
	try {
		await raise(before);
		await before.stop(context);
		let server = await testServer({ plugins: [root], dataDir: before.dataDir }, context);
		try {
			const calls = await recordNotifications(server);
			const expectAlert = (id: string) => [
				"notify",
				id,
				"Pi Roam · Request waiting",
				"Global",
				join(server.dataDir, "server.sock"),
			];
			const global = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
			const guest = await person(server, { name: "Guest", in: [global] }, context);
			await raise(server, guest.person);
			const first = await raise(server);
			await t.waitFor(async () => {
				assert.ok((await calls()).includes(first.request));
			});
			const second = await raise(server);
			await t.waitFor(async () => {
				assert.ok((await calls()).includes(second.request));
			});
			const expected = [...expectAlert(first.request), ...expectAlert(second.request)];
			assert.deepEqual(await calls(), expected);
			assert.deepEqual(server.errors, []);
			server = await server.restart(context);
			const third = await raise(server);
			await t.waitFor(async () => {
				assert.ok((await calls()).includes(third.request));
			});
			assert.deepEqual(await calls(), [...expected, ...expectAlert(third.request)]);
			assert.deepEqual(server.errors, []);
		} finally {
			await server.close(context);
		}
	} finally {
		await before.close(context);
	}
});

it("only owners can trigger the helper's test command", mac, async () => {
	const server = await testServer({ plugins: [root] }, context);
	try {
		const calls = await recordNotifications(server);
		const guest = await person(server, { name: "Guest" }, context);
		const other = await server.client(guest, context);
		await assert.rejects(
			other.root((ctx) => ctx.get(TestNotification, {}), context),
			(error) => isChordError(error, "forbidden"),
		);
		const client = await server.client(await owner(server, context), context);
		await client.root(async (ctx) => {
			const test = await ctx.get(TestNotification, {});
			await test.send({}, ctx);
		}, context);
		assert.deepEqual(await calls(), ["test", join(server.dataDir, "server.sock")]);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});

it("routes a local click to the owner once, even if the desktop attaches after the click", mac, async () => {
	const server = await testServer({ plugins: [root] }, context);
	try {
		const commands = await server.host.registry(ServerCommands, context);
		const open = commands.value.get("pi-notifications-open");
		assert.ok(open);
		assert.equal(await open.run(context, "../../settings"), false);
		assert.equal(await open.run(context, "request-1"), true);
		const client = await server.client(await owner(server, context), context);
		await client.root(async (ctx) => {
			const clicks = await ctx.get(Clicks, {});
			const ticket = await until(clicks.pending, (value) => !!value, ctx);
			assert.equal(await clicks.take({ ticket }, ctx), "request-1");
			assert.equal(await clicks.take({ ticket }, ctx), null);
			await open.run(context, "request-2");
			const next = await until(clicks.pending, (value) => !!value && value !== ticket, ctx);
			assert.equal(await clicks.take({ ticket }, ctx), null);
			assert.equal(await clicks.take({ ticket: next }, ctx), "request-2");
		}, context);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});

it("persists per-device subscriptions and skips revoked, expired and disabled browsers", async (t) => {
	let server = await testServer({ plugins: [root] }, context);
	try {
		const me = await owner(server, context);
		const guest = await server.client(await person(server, { name: "Guest" }, context), context);
		await assert.rejects(
			guest.root((ctx) => ctx.get(WebPush, {}), context),
			(e) => isChordError(e, "forbidden"),
		);
		const calls: string[] = [];
		const real = fetch;
		const provider = "https://web.push.apple.com/";
		let expire = false;
		t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
			if (!String(url).startsWith(provider)) return real(url, opts);
			const name = url.slice(provider.length);
			calls.push(name);
			return new Response(null, { status: expire && name === "phone" ? 410 : 201 });
		});
		const origin = `http://127.0.0.1:${server.port}`;
		async function register(name: string) {
			return server.host.root(async (ctx) => {
				const { signIn } = await (await ctx.get(SignIns, {})).issue(
					{ person: me.person, name: me.name, provider: "test", subject: me.person, kind: "browser", label: name },
					ctx,
				);
				const store = await ctx.get(PushStore, {});
				const subscription = {
					endpoint: provider + name,
					keys: { auth: randomBytes(16).toString("base64url"), p256dh: newKeys().publicKey },
				};
				assert.equal(await store.enable({ signIn, subscription, origin: "https://unknown.example" }, ctx), false);
				assert.equal(await store.enable({ signIn, subscription, origin }, ctx), true);
				return signIn;
			}, context);
		}
		const a = await register("laptop");
		await raise(server);
		await t.waitFor(() => assert.equal(calls.length, 2));
		const b = await register("phone");
		const c = await register("desktop");
		const key = await server.host.root(async (ctx) => (await ctx.get(PushStore, {})).publicKey.value, context);
		server = await server.restart(context);
		await server.host.root(async (ctx) => {
			assert.equal((await ctx.get(PushStore, {})).publicKey.value, key);
			await (await ctx.get(SignIns, {})).revoke({ person: me.person, signIn: a }, ctx);
		}, context);
		expire = true;
		await raise(server);
		await t.waitFor(async () =>
			server.host.root(async (ctx) => {
				const store = await ctx.get(PushStore, {});
				assert.equal(await store.enabled({ signIn: a }, ctx), false);
				assert.equal(await store.enabled({ signIn: b }, ctx), false);
				assert.equal(await store.enabled({ signIn: c }, ctx), true);
			}, context),
		);
		await t.waitFor(() => assert.equal(calls.length, 6));
		assert.deepEqual(calls.slice(0, 4), ["laptop", "laptop", "phone", "desktop"]);
		assert.deepEqual(calls.slice(4).sort(), ["desktop", "phone"]);
		await server.host.root(async (ctx) => {
			const store = await ctx.get(PushStore, {});
			await store.disable({ signIn: c }, ctx);
			assert.equal(await store.enabled({ signIn: c }, ctx), false);
		}, context);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});
