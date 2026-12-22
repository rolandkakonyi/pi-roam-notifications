import { method, nul, obj, Server, str, union } from "@earendil-works/pi-roam/v1";
import { notificationsPlugin } from "./plugin.ts";

// Pending is a one-use ticket. Only the server Mac's owner can exchange it for a request ID.
export const Clicks = notificationsPlugin.remote("clicks", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { pending: str() },
	methods: { take: method(obj({ ticket: str() }), union([str(), nul()])) },
});
