import assert from "node:assert/strict";
import { it } from "node:test";
import type { RequestId } from "@earendil-works/pi-roam/v1";
import { inboxURL, notificationBody, readInbox } from "../plugin/inbox.ts";

it("shows workspace and session once and omits personal requester names", () => {
	assert.equal(notificationBody({ place: "Root › Media › Review", asker: "Review's agent" }), "Media › Review");
	assert.equal(notificationBody({ place: "Root › Media", asker: "Review's agent" }), "Media › Review");
	assert.equal(notificationBody({ place: "Root", asker: "Alice" }), "Global");
});

it("uses the relay server ID for desktop links and omits links without a known relay route", () => {
	const server = "01932211-3434-7541-aaaa-1234567890ab";
	const relay = `https://radius.earendil.com/pi/team/${server}`;
	const base = `com.earendil.pi-roam://open/${server}/-/~inbox`;
	assert.equal(inboxURL(relay, "one two"), `${base}/one%20two?app=pi.coding.app`);
	assert.equal(inboxURL(relay), `${base}?app=pi.coding.app`);
	assert.equal(inboxURL(undefined, "a"), undefined);
	assert.equal(inboxURL("https://example.org", "a"), undefined);
});

it("follows every actionable page and includes each request once", async () => {
	const a = { request: "a" as RequestId };
	const b = { request: "b" as RequestId };
	const rows = await readInbox(async (after) => {
		if (!after) return { rows: [a], next: a.request };
		assert.equal(after, a.request);
		return { rows: [a, b] };
	});
	assert.deepEqual([...rows.values()], [a, b]);
});
