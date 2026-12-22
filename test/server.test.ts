import assert from "node:assert/strict";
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
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { TestNotification } from "../plugin/contract.ts";
import { Clicks } from "../plugin/own.ts";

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
