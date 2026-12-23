import type { HttpResponse } from "@earendil-works/pi-roam/v1/server";

// A separate registration scoped to /pi-notifications/ never controls Pi Roam's pages.
const script = new TextEncoder().encode(`
self.addEventListener("push", event => {
	const { title, body, navigate } = event.data.json().notification;
	event.waitUntil(self.registration.showNotification(title, { body, data: navigate }));
});
self.addEventListener("notificationclick", event => {
	event.notification.close();
	const url = new URL(event.notification.data);
	if (url.origin === self.location.origin && /^\\/-\\/~inbox(?:\\/[^/]+)?$/.test(url.pathname)) {
		event.waitUntil(self.clients.openWindow(url.href));
	}
});
`);

export async function worker() {
	return {
		kind: "bytes",
		mime: "text/javascript; charset=utf-8",
		headers: { "Cache-Control": "no-cache" },
		size: script.length,
		read: async (start, length) => script.slice(start, start + length),
	} satisfies HttpResponse;
}
