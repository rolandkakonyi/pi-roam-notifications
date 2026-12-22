import { bool, method, obj, Server } from "@earendil-works/pi-roam/v1";
import { notificationsPlugin } from "./plugin.ts";

export const TestNotification = notificationsPlugin.remote("test", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { supported: bool() },
	methods: { send: method(obj({})) },
});
