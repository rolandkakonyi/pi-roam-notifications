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
import { useEffect } from "react";
import { TestNotification } from "./contract.ts";
import { Clicks } from "./own.ts";
import { notificationsPlugin } from "./plugin.ts";
import { Notifications, preferences } from "./preferences.tsx";

const sendTest: Command = {
	id: notificationsPlugin.id("send-test"),
	title: preferences.message("macTest"),
	icon: InboxIcon,
};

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
});
