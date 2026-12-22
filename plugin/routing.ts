import { type FacetHost, method, nul, obj, type PiRoamPrincipal, str, union, uuidv7 } from "@earendil-works/pi-roam/v1";
import { admitOwner, People, ServerCommands } from "@earendil-works/pi-roam/v1/server";
import { Clicks } from "./own.ts";
import { notificationsPlugin } from "./plugin.ts";

export const LocalClicks = notificationsPlugin.local("local-clicks", {
	version: 1,
	params: {},
	members: {
		pending: str(),
		take: method(obj({ ticket: str() }), union([str(), nul()])),
	},
});

export function serveClicks(host: FacetHost<PiRoamPrincipal>) {
	host.serve(LocalClicks, (_params, self) => {
		const pending = self.writable("");
		let request = "";
		let expires = 0;
		self.contribute(ServerCommands, {
			name: "pi-notifications-open",
			run: async (_ctx, args) => {
				// The Mac helper sends just the ID or "" for the Inbox. Never accept a URL.
				if (typeof args !== "string" || !/^[a-zA-Z0-9_-]{0,128}$/.test(args)) return false;
				request = args;
				// The app may still be opening its window. Don't redirect an unrelated later launch.
				expires = Date.now() + 30000;
				pending.set(uuidv7());
				return true;
			},
		});
		return {
			pending: self.derive([pending], ([value]) => value),
			take: async ({ ticket }) => {
				if (!ticket || ticket !== pending.value) return null;
				pending.set("");
				return Date.now() < expires ? request : null;
			},
		};
	});

	host.serve(
		Clicks,
		(_params, principal, _admitted, self) => {
			const local = self.get(LocalClicks, {});
			const people = self.get(People, {});
			return {
				pending: local.pending,
				take: async (args, ctx) => {
					if (principal.kind !== "person" || principal.person !== (await people.owner({}, ctx)).person)
						return null;
					return local.take(args, ctx);
				},
			};
		},
		{ admit: admitOwner },
	);
}
