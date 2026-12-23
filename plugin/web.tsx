import { defineFacet, isLoopback, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	type Command,
	command,
	homePath,
	InboxIcon,
	navigate,
	pageHold,
	useAction,
	useCommand,
	useHeld,
	useMe,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { HostNeedsSeparateBar } from "@earendil-works/pi-roam/v1/web/chrome";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useState } from "react";
import { desktopEnabled } from "./browser.ts";
import { TestNotification, WebPush } from "./contract.ts";
import { Clicks } from "./own.ts";
import { notificationsPlugin } from "./plugin.ts";
import { Notifications, preferences } from "./preferences.tsx";

const sendTest: Command = {
	id: notificationsPlugin.id("send-test"),
	title: preferences.message("macTest"),
	icon: InboxIcon,
};

// Keep the signed-in Inbox page as the fallback, including for old or already opened alerts.
function WebClicks() {
	const me = useMe();
	const native = useRegistry(HostNeedsSeparateBar);
	// Pi normalizes away fragments before the web facet loads.
	const [{ ticket, enabled }] = useState(() => {
		const ticket = new URL(location.href).searchParams.get("pi-notifications");
		return { ticket, enabled: !!ticket && desktopEnabled() };
	});
	const open = enabled && !native && me?.kind === "person" && me.owner;
	const hold = useHeld(WebPush, open ? {} : undefined, ["desktop"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(held);
	useEffect(() => {
		if (!ticket) return;
		const url = new URL(location.href);
		if (url.searchParams.get("pi-notifications") !== ticket) return;
		url.searchParams.delete("pi-notifications");
		history.replaceState(history.state, "", url);
	}, [ticket]);
	useEffect(() => {
		if (ticket && held?.data.desktop) void overlap((ctx) => held.plain.openDesktop({ ticket }, ctx));
	}, [held, overlap, ticket]);
	return null;
}

function DesktopClicks() {
	const me = useMe();
	const native = useRegistry(HostNeedsSeparateBar);
	const local = native && isLoopback(new URL(location.href)) && me?.kind === "person" && me.owner;
	const hold = useHeld(Clicks, local ? {} : undefined, ["pending"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const ticket = held?.data.pending;
	const { overlap } = useAction(held);
	useEffect(() => {
		if (!ticket || !held) return;
		void overlap(async (ctx) => {
			const request = await held.plain.take({ ticket }, ctx);
			if (request !== null) navigate(homePath(request ? ["~inbox", request] : ["~inbox"], CodingApp));
		});
	}, [held, ticket, overlap]);
	return null;
}

function NotificationCommand() {
	const me = useMe();
	const hold = useHeld(TestNotification, me?.kind === "person" && me.owner ? {} : undefined, ["supported"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	useCommand(sendTest, held?.data.supported ? () => action.run((ctx) => held.plain.send({}, ctx)) : undefined);
	return null;
}

export default defineFacet((_host, self) => {
	self.contribute(Translations, preferences.translations);
	preferenceSection(self, {
		name: "inbox-notifications",
		title: preferences.message("title"),
		icon: InboxIcon,
		component: Notifications,
	});
	command(self, sendTest);
	pageHold(self, NotificationCommand);
	pageHold(self, DesktopClicks);
	pageHold(self, WebClicks);
});
