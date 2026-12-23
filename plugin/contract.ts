import { bool, method, obj, Server, str } from "@earendil-works/pi-roam/v1";
import { notificationsPlugin } from "./plugin.ts";

export const TestNotification = notificationsPlugin.remote("test", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { supported: bool() },
	methods: { send: method(obj({})) },
});

export const workerPath = "/pi-notifications/sw.js";
export const Subscription = obj({
	endpoint: str({ min: 1, max: 4096 }),
	keys: obj({ auth: str({ min: 22, max: 24 }), p256dh: str({ min: 87, max: 88 }) }),
});

export const WebPush = notificationsPlugin.remote("web-push", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { publicKey: str(), mac: bool(), installed: bool(), desktop: bool() },
	methods: {
		enabled: method(obj({}), bool()),
		enable: method(Subscription, bool()),
		disable: method(obj({})),
		openDesktop: method(obj({ ticket: str({ max: 64 }) }), bool()),
		setMac: method(obj({ enabled: bool() })),
	},
});
