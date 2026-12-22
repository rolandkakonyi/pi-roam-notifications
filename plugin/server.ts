import {
	arr,
	bool,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	obj,
	type PiRoamPrincipal,
	RequestInbox,
	type StoreSelf,
	str,
	until,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, People, PublicAddresses, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { TestNotification } from "./contract.ts";
import { readInbox } from "./inbox.ts";
import { sendNotification } from "./mac.ts";
import { notificationsPlugin } from "./plugin.ts";
import { LocalClicks, serveClicks } from "./routing.ts";

const supported = process.platform === "darwin";
const Seen = notificationsPlugin.document("seen", {
	version: 1,
	schema: obj({ initialized: bool(), ids: arr(str()) }),
	initial: () => ({ initialized: false, ids: [] }),
	persist: true,
	checkpointWhen: () => true,
});

function monitor(self: StoreSelf<PiRoamPrincipal>) {
	// Keep the socket command available even with no desktop window.
	self.get(LocalClicks, {});
	const seen = self.document(Seen);
	const runtime = self.registry(ServerRuntime);
	const addresses = self.registry(PublicAddresses);
	const people = self.get(People, {});

	async function watch(ctx: Ctx<PiRoamPrincipal>) {
		const inbox = await ctx.get(RequestInbox, {});
		for (;;) {
			const revision = inbox.revision.value;
			const pending = await readInbox((after) => inbox.actionablePage({ limit: 100, ...(after && { after }) }, ctx));
			// A revision may change mid-page or while a helper is running.
			if (inbox.revision.value !== revision) continue;

			// Baseline the first snapshot silently. Retain only IDs still waiting for us.
			const known = new Set(seen.value.initialized ? seen.value.ids : pending.keys());
			const ids = [...pending.keys()].filter((id) => known.has(id));
			if (!seen.value.initialized || ids.length !== known.size) {
				await seen.change((draft) => {
					draft.initialized = true;
					draft.ids = ids;
				}, ctx);
			}

			for (const [id, row] of pending) {
				if (inbox.revision.value !== revision) break;
				if (known.has(id)) continue;
				await sendNotification(runtime.value, addresses.value, ctx, row);
				// onLive retries failures with backoff; never acknowledge a failed submission.
				await seen.change((draft) => {
					draft.ids.push(id);
				}, ctx);
			}
			await until(inbox.revision, (current) => current !== revision, ctx);
		}
	}

	self.onLive(async (lifetime) => {
		const owner = await people.owner({}, lifetime);
		await runtime.value.host.root(watch, lifetime, { principal: { kind: "person", ...owner } });
	});
}

export default defineFacet((host) => {
	serveClicks(host);
	if (supported) contribute(host, notificationsPlugin.id("monitor"), monitor);
	host.serve(
		TestNotification,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const addresses = self.registry(PublicAddresses);
			return {
				supported: constant(supported),
				send: (_args, ctx) => sendNotification(runtime.value, addresses.value, ctx),
			};
		},
		{ admit: admitOwner },
	);
});
