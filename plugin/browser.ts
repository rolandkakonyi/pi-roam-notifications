import { workerPath } from "./contract.ts";

export const desktopPreference = "rolandk.notifications.openDesktop";

// iPadOS can identify itself as Macintosh in desktop browsing mode.
export function macBrowser() {
	return navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints < 2;
}

export function desktopEnabled() {
	return macBrowser() && localStorage.getItem(desktopPreference) === "on";
}

// Declarative Web Push can share Pi's root registration without modifying its offline worker.
function declarative() {
	return (window as Window & { pushManager?: PushManager }).pushManager;
}

export function supported() {
	return (
		window.isSecureContext &&
		"Notification" in window &&
		(!!declarative() || ("serviceWorker" in navigator && "PushManager" in window))
	);
}

async function manager() {
	const direct = declarative();
	if (direct) return direct;
	const registration = await navigator.serviceWorker.register(workerPath);
	// navigator.serviceWorker.ready would wait for the worker controlling the page, not ours.
	if (!registration.active) {
		const worker = registration.installing ?? registration.waiting;
		if (!worker) throw new Error("Notification worker missing.");
		await new Promise<void>((resolve, reject) => {
			worker.onstatechange = () => {
				if (worker.state === "activated") resolve();
				if (worker.state === "redundant") reject(new Error("Notification worker unavailable."));
			};
		});
	}
	return registration.pushManager;
}

function keyBytes(publicKey: string) {
	const key = atob(publicKey.replaceAll("-", "+").replaceAll("_", "/"));
	return Uint8Array.from(key, (c) => c.charCodeAt(0));
}

export async function subscribe(publicKey: string) {
	if ((await Notification.requestPermission()) !== "granted") return "denied";
	const api = await manager();
	let subscription: PushSubscription;
	try {
		subscription = await api.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
	} catch (error) {
		// A root subscription may belong to another application. Never replace it silently.
		if (error instanceof DOMException && error.name === "InvalidStateError") return "conflict";
		return "failed";
	}
	const { auth, p256dh } = subscription.toJSON().keys ?? {};
	if (!auth || !p256dh) throw new Error("Missing subscription keys.");
	return { endpoint: subscription.endpoint, keys: { auth, p256dh } };
}

export async function unsubscribe(publicKey: string) {
	const subscription = await (await manager()).getSubscription();
	const key = subscription?.options.applicationServerKey;
	const expected = keyBytes(publicKey);
	if (key && key.byteLength === expected.length && new Uint8Array(key).every((b, i) => b === expected[i]))
		await subscription?.unsubscribe();
}
