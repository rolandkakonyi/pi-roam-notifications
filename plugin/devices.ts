import {
	arr,
	bool,
	type Ctx,
	constant,
	type FacetHost,
	forbidden,
	isLoopback,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	SignInId,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, People, PublicAddresses, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Subscription, WebPush } from "./contract.ts";
import { macInstalled } from "./mac.ts";
import { notificationsPlugin } from "./plugin.ts";
import { message, newKeys, push } from "./push.ts";
import { watchInbox } from "./watch.ts";

const Devices = notificationsPlugin.document("devices", {
	version: 1,
	schema: obj({
		publicKey: str(),
		privateKey: str(),
		mac: union([bool(), nul()]),
		devices: arr(obj({ signIn: SignInId, origin: str(), subscription: Subscription, seen: arr(str()) })),
	}),
	initial: () => ({ publicKey: "", privateKey: "", mac: null, devices: [] }),
	persist: true,
	checkpointWhen: () => true,
});

export const PushStore = notificationsPlugin.local("push-store", {
	version: 1,
	params: {},
	members: {
		publicKey: str(),
		mac: union([bool(), nul()]),
		setMac: method(obj({ enabled: bool() })),
		enabled: method(obj({ signIn: SignInId }), bool()),
		enable: method(obj({ signIn: SignInId, origin: str(), subscription: Subscription }), bool()),
		disable: method(obj({ signIn: SignInId })),
	},
});

function signIn(ctx: Ctx<PiRoamPrincipal>) {
	if (ctx.principal?.kind !== "person" || !ctx.principal.signIn) throw forbidden("A browser sign-in is required.");
	return ctx.principal.signIn;
}

export function serveDevices(host: FacetHost<PiRoamPrincipal>) {
	host.serve(
		PushStore,
		(_params, self) => {
			const stored = self.document(Devices);
			const people = self.get(People, {});
			const signIns = self.get(SignIns, {});
			const addresses = self.registry(PublicAddresses);
			const allowed = (origin: string) =>
				isLoopback(new URL(origin)) ||
				addresses.value.some((address) => address.kind === "host" && address.origin === origin);
			self.onLive(async (ctx) => {
				if (!stored.value.publicKey)
					await stored.change((draft) => {
						Object.assign(draft, newKeys());
					}, ctx);
			});
			// The snapshot seeds a new subscription only. Retesting never acknowledges a pending retry.
			let pending: string[] = [];
			async function active(signIn: SignInId, ctx: Ctx<PiRoamPrincipal>) {
				const { person } = await people.owner({}, ctx);
				let after: string | undefined;
				do {
					const page = await signIns.rows.ofPersonByLastUse.page({ person }, 100, ctx, { after });
					if (page.items.some((row) => row.signIn === signIn)) return true;
					after = page.next;
				} while (after);
				return false;
			}
			watchInbox(self, async (rows, current, ctx) => {
				pending = [...rows.keys()];
				if (!stored.value.devices.length) return;
				const ids = new Set<string>(pending);
				await stored.change((draft) => {
					for (const device of draft.devices) device.seen = device.seen.filter((id) => ids.has(id));
				}, ctx);

				const outcomes = await Promise.all(
					stored.value.devices.map(async ({ signIn, origin, subscription, seen }) => {
						const same = (d: { signIn: string; subscription: { endpoint: string } }) =>
							d.signIn === signIn && d.subscription.endpoint === subscription.endpoint;
						for (const id of ids) {
							if (seen.includes(id)) continue;
							// A sign-in can be revoked while a previous submission is in flight.
							const valid = allowed(origin) && (await active(signIn, ctx));
							if (!current() || !stored.value.devices.some(same)) break;
							const result = valid
								? await push(stored.value, subscription, message(origin, id), ctx)
								: "expired";
							if (result === "failed") return false;
							await stored.change((draft) => {
								if (result === "expired") draft.devices = draft.devices.filter((d) => !same(d));
								else draft.devices.find(same)?.seen.push(id);
							}, ctx);
							if (result === "expired") break;
						}
						return true;
					}),
				);
				if (!outcomes.every(Boolean)) throw new Error("Web Push submission failed.");
			});
			return {
				publicKey: self.derive([stored], ([state]) => state.publicKey),
				mac: self.derive([stored], ([state]) => state.mac),
				setMac: async ({ enabled }, ctx) => {
					await stored.change((draft) => {
						draft.mac = enabled;
					}, ctx);
					return null;
				},
				enabled: async ({ signIn }) => stored.value.devices.some((d) => d.signIn === signIn),
				enable: async ({ signIn, origin, subscription }, ctx) => {
					if (!allowed(origin)) return false;
					if ((await push(stored.value, subscription, message(origin), ctx)) !== "accepted") return false;
					await stored.change((draft) => {
						const existing = draft.devices.find((d) => d.signIn === signIn);
						const seen = existing ? [...existing.seen] : [...pending];
						draft.devices = draft.devices.filter(
							(d) => d.signIn !== signIn && d.subscription.endpoint !== subscription.endpoint,
						);
						draft.devices.push({ signIn, origin, subscription, seen });
					}, ctx);
					return true;
				},
				disable: async ({ signIn }, ctx) => {
					await stored.change((draft) => {
						draft.devices = draft.devices.filter((d) => d.signIn !== signIn);
					}, ctx);
					return null;
				},
			};
		},
		{ untraced: true },
	);

	host.serve(
		WebPush,
		(_params, principal, _admitted, self) => {
			const store = self.get(PushStore, {});
			const installed = macInstalled(self.registry(ServerRuntime).value.home);
			const people = self.get(People, {});
			async function check(ctx: Ctx<PiRoamPrincipal>) {
				if (principal.kind !== "person" || principal.person !== (await people.owner({}, ctx)).person)
					throw forbidden("Only the machine owner may configure notifications.");
			}
			return {
				publicKey: store.publicKey,
				mac: self.derive([store.mac], ([mac]) => mac ?? installed),
				installed: constant(installed),
				setMac: async (args, ctx) => {
					await check(ctx);
					return store.setMac(args, ctx);
				},
				enabled: async (_, ctx) => {
					await check(ctx);
					return store.enabled({ signIn: signIn(ctx) }, ctx);
				},
				enable: async (subscription, ctx) => {
					await check(ctx);
					if (!ctx.admittedOrigin) return false;
					return store.enable({ signIn: signIn(ctx), origin: ctx.admittedOrigin, subscription }, ctx);
				},
				disable: async (_, ctx) => {
					await check(ctx);
					return store.disable({ signIn: signIn(ctx) }, ctx);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);
}
