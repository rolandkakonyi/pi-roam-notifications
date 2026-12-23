import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, Question } from "@earendil-works/pi-roam/v1";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { message, newKeys } from "../plugin/push.ts";

it(
	"subscribes from phone settings alongside Pi's offline worker and delivers an owner request",
	{ skip: BROWSER_SKIP, timeout: 60000 },
	async (t) => {
		const page = await openPage(
			{ plugins: [fileURLToPath(new URL("../plugin/", import.meta.url))], as: owner, viewport: PHONE },
			context,
		);
		const { server, browser } = page;
		try {
			const sub = {
				endpoint: "https://fcm.googleapis.com/fcm/send/browser-test",
				keys: { auth: randomBytes(16).toString("base64url"), p256dh: newKeys().publicKey },
			};
			const sends: RequestInit[] = [];
			const real = fetch;
			t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
				if (url !== sub.endpoint) return real(url, options);
				sends.push(options);
				return new Response(null, { status: 201 });
			});
			await page.open("/?modal=pi.chrome.me/inbox-notifications");
			await t.waitFor(async () => assert.match(await browser.text("body"), /Enable Web Push/), { timeout: 8000 });
			await browser.evaluate(`Notification.requestPermission=async()=>"granted";
			void Object.defineProperty(window, "pushManager", {configurable:true, value: undefined});
			PushManager.prototype.subscribe=async function(options){
				if (!options.userVisibleOnly || options.applicationServerKey.length!==65) throw Error();
				return {endpoint: ${JSON.stringify(sub.endpoint)},toJSON:()=>(${JSON.stringify(sub)})};
			};`);
			const click = (label: string) =>
				browser.evaluate(
					`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes(${JSON.stringify(label)})).click()`,
				);
			if (process.platform === "darwin") {
				await browser.evaluate(`Object.defineProperty(navigator, "userAgent", {value: "Macintosh"});
				void Object.defineProperty(navigator, "maxTouchPoints", {value: 0});`);
			}
			await click("Enable Web Push");
			await t.waitFor(async () => assert.match(await browser.text("body"), /Test submitted/), { timeout: 5000 });
			assert.deepEqual(
				await browser.evaluate(
					`navigator.serviceWorker.getRegistrations().then(rs=>rs.map(r=>new URL(r.scope).pathname).sort())`,
				),
				["/", "/pi-notifications/"],
			);
			assert.equal(sends.length, 1);
			if (process.platform === "darwin") {
				await t.waitFor(async () => assert.match(await browser.text("body"), /Open web alerts in the desktop app/));
				await click("Open web alerts in the desktop app");
				await t.waitFor(async () =>
					assert.match(await browser.text("body"), /Open web alerts in this browser only/),
				);
			}
			assert.deepEqual(await browser.leave(), []);
			const request = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				return raiseAsServer(
					things,
					Question,
					{
						workspace: await things.pi({}, ctx),
						by: { kind: "manual" },
						to: [page.as.person],
						why: "Private",
						input: { question: "Review homepage?" },
					},
					ctx,
				);
			}, context);
			await t.waitFor(() => assert.equal(sends.length, 2));
			// An unknown ticket (e.g. after a server restart) must still open the request in the browser.
			await browser.open(message(page.origin, request.request, randomUUID()).notification.navigate);
			await t.waitFor(
				async () =>
					assert.equal(
						await browser.evaluate("location.href"),
						message(page.origin, request.request).notification.navigate,
					),
				{ timeout: 5000 },
			);
			await t.waitFor(async () => assert.match(await browser.text("body"), /Review homepage/), { timeout: 5000 });
			// Model a declarative browser on the same origin. Sign-in and submit still use the real plugin.
			await page.open("/?modal=pi.chrome.me/inbox-notifications");
			await t.waitFor(async () => assert.match(await browser.text("body"), /Turn off Web Push/), { timeout: 5000 });
			await browser.evaluate(`Notification.requestPermission=async()=>"granted";
			void Object.defineProperty(window, "pushManager", {value: {
				getSubscription: async()=>null,
				subscribe: async()=>({endpoint:${JSON.stringify(sub.endpoint)},toJSON:()=>(${JSON.stringify(sub)})})
			}});`);
			await click("Turn off Web Push");
			await t.waitFor(async () => assert.match(await browser.text("body"), /Enable Web Push/));
			await click("Enable Web Push");
			await t.waitFor(async () => assert.equal(sends.length, 3));
			assert.deepEqual(browser.errors, []);
			assert.deepEqual(server.errors, []);
		} finally {
			await page.close(context);
		}
	},
);
