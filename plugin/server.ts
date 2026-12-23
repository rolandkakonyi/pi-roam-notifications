import {
	arr,
	bool,
	constant,
	contribute,
	defineFacet,
	obj,
	type PiRoamPrincipal,
	type StoreSelf,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, Http, PublicAddresses, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { TestNotification, workerPath } from "./contract.ts";
import { PushStore, serveDevices } from "./devices.ts";
import { macInstalled, sendNotification } from "./mac.ts";
import { notificationsPlugin } from "./plugin.ts";
import { worker } from "./push-worker.ts";
import { LocalClicks, serveClicks } from "./routing.ts";
import { watchInbox } from "./watch.ts";

const Seen = notificationsPlugin.document("seen", {
	version: 1,
	schema: obj({ initialized: bool(), ids: arr(str()) }),
	initial: () => ({ initialized: false, ids: [] }),
	persist: true,
	checkpointWhen: () => true,
});

function monitor(self: StoreSelf<PiRoamPrincipal>) {
	const devices = self.get(PushStore, {});
	if (process.platform !== "darwin") return;
	// Keep the socket command available even with no desktop window.
	self.get(LocalClicks, {});
	const seen = self.document(Seen);
	const runtime = self.registry(ServerRuntime);
	const addresses = self.registry(PublicAddresses);
	watchInbox(self, async (pending, current, ctx) => {
		// Remember an installed helper so a missing binary retries rather than silently dropping alerts.
		if (devices.mac.value === null && macInstalled(runtime.value.home)) await devices.setMac({ enabled: true }, ctx);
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
			if (!current()) break;
			if (known.has(id)) continue;
			if (devices.mac.value) await sendNotification(runtime.value, addresses.value, ctx, row);
			// onLive retries failures with backoff; never acknowledge a failed submission.
			await seen.change((draft) => {
				draft.ids.push(id);
			}, ctx);
		}
	});
}

export default defineFacet((host, facet) => {
	facet.contribute(Http, { routes: { [`GET ${workerPath}`]: { public: true, handler: worker } } });
	serveDevices(host);
	serveClicks(host);
	contribute(host, notificationsPlugin.id("monitor"), monitor);
	host.serve(
		TestNotification,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const addresses = self.registry(PublicAddresses);
			return {
				supported: constant(macInstalled(runtime.value.home)),
				send: (_args, ctx) => sendNotification(runtime.value, addresses.value, ctx),
			};
		},
		{ admit: admitOwner },
	);
});
