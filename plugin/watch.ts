import {
	type Ctx,
	type PiRoamPrincipal,
	type RequestId,
	RequestInbox,
	type RequestView,
	type StoreSelf,
	until,
} from "@earendil-works/pi-roam/v1";
import { People, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { readInbox } from "./inbox.ts";

// Each delivery channel has its own lifetime so a slow provider or retry never holds up the other.
export function watchInbox(
	self: StoreSelf<PiRoamPrincipal>,
	deliver: (
		pending: ReadonlyMap<RequestId, RequestView>,
		current: () => boolean,
		ctx: Ctx<PiRoamPrincipal>,
	) => Promise<void>,
) {
	const runtime = self.registry(ServerRuntime);
	const people = self.get(People, {});
	self.onLive(async (lifetime) => {
		const owner = await people.owner({}, lifetime);
		await runtime.value.host.root(
			async (ctx) => {
				const inbox = await ctx.get(RequestInbox, {});
				for (;;) {
					const revision = inbox.revision.value;
					const current = () => inbox.revision.value === revision;
					const pending = await readInbox((after) =>
						inbox.actionablePage({ limit: 100, ...(after && { after }) }, ctx),
					);
					// A revision may change mid-page or while a notification is in flight.
					if (current()) await deliver(pending, current, ctx);
					await until(inbox.revision, (value) => value !== revision, ctx);
				}
			},
			lifetime,
			{ principal: { kind: "person", ...owner } },
		);
	});
}
