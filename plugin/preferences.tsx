import { Button, Stack } from "@earendil-works/elanor-react";
import { isLoopback, PublicBase } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowHeading,
	RowNote,
	useAction,
	useHeld,
	useMe,
	useMessages,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { HostNeedsSeparateBar } from "@earendil-works/pi-roam/v1/web/chrome";
import { useEffect, useState } from "react";
import { desktopEnabled, desktopPreference, macBrowser, subscribe, supported, unsubscribe } from "./browser.ts";
import { WebPush } from "./contract.ts";
import { notificationsPlugin } from "./plugin.ts";

export const preferences = notificationsPlugin.messages({
	en: {
		macTest: "Send test Inbox notification on the server Mac",
		title: "Inbox notifications",
		owner: "Only the machine owner can set up Inbox notifications.",
		web: "This browser",
		mac: "Server Mac",
		handoff:
			"Only use this on the Mac running Pi. Clicking a web alert opens a browser tab, then brings Pi Roam forward on the server Mac. No helper needed.",
		desktopOn: "Open web alerts in the desktop app",
		desktopOff: "Open web alerts in this browser only",
		macNote: "Native alerts show workspace and session names. Turn them off if you also use Web Push on this Mac.",
		detail:
			"Receive a generic alert when a new request needs you. Your browser’s push service delivers the encrypted notification. Tap it to open the request on this Pi.",
		browser: "Open Pi Roam in a supported browser. On iPhone or iPad, add it to the Home Screen, then open it there.",
		host: "Open Pi Roam at its primary HTTPS address to set up notifications.",
		enable: "Enable Web Push and send a test",
		test: "Send a test notification",
		disable: "Turn off Web Push",
		on: "Enable native alerts",
		off: "Turn off native alerts",
		conflict:
			"This browser has another push subscription for this address. Remove it in the original app or use another browser profile.",
		denied: "Allow notifications in browser or system settings, then try again.",
		failed: "Could not set up Web Push. Check the browser, Pi address and push service, then try again.",
		sent: "Test submitted. Check your notifications.",
	},
	de: {
		macTest: "Testbenachrichtigung für den Posteingang auf dem Server-Mac senden",
		title: "Posteingangsbenachrichtigungen",
		owner: "Nur der Gerätebesitzer kann Benachrichtigungen einrichten.",
		web: "Dieser Browser",
		mac: "Server-Mac",
		handoff:
			"Nur auf dem Mac verwenden, auf dem Pi läuft. Ein Klick öffnet einen Browser-Tab und holt Pi Roam auf dem Server-Mac in den Vordergrund. Keine Hilfs-App nötig.",
		desktopOn: "Webhinweise in der Desktop-App öffnen",
		desktopOff: "Webhinweise nur im Browser öffnen",
		macNote:
			"Native Hinweise zeigen Arbeitsbereich und Sitzung. Deaktiviere sie, wenn du auf diesem Mac auch Web Push nutzt.",
		detail:
			"Erhalte bei neuen Anfragen einen neutralen Hinweis. Der Push-Dienst des Browsers stellt ihn verschlüsselt zu. Tippe darauf, um die Anfrage auf diesem Pi zu öffnen.",
		browser:
			"Öffne Pi Roam in einem unterstützten Browser. Auf iPhone und iPad zum Home-Bildschirm hinzufügen und dort öffnen.",
		host: "Öffne Pi Roam unter seiner primären HTTPS-Adresse, um Benachrichtigungen einzurichten.",
		enable: "Web Push aktivieren und testen",
		test: "Testbenachrichtigung senden",
		disable: "Web Push deaktivieren",
		on: "Native Hinweise aktivieren",
		off: "Native Hinweise deaktivieren",
		conflict:
			"Für diese Adresse besteht bereits ein anderes Push-Abo. Entferne es in der bisherigen App oder verwende ein anderes Browserprofil.",
		denied: "Erlaube Benachrichtigungen in den Browser- oder Systemeinstellungen und versuche es erneut.",
		failed:
			"Web Push konnte nicht eingerichtet werden. Prüfe Browser, Pi-Adresse und Push-Dienst und versuche es erneut.",
		sent: "Test abgeschickt. Prüfe deine Benachrichtigungen.",
	},
});

export function Notifications() {
	const { t } = useMessages(preferences);
	const me = useMe();
	const native = useRegistry(HostNeedsSeparateBar);
	const owner = me?.kind === "person" && me.owner;
	const local = isLoopback(new URL(location.href));
	const addresses = useHeld(PublicBase, owner && !local ? {} : undefined, ["host"]);
	const hold = useHeld(WebPush, owner ? {} : undefined, ["publicKey", "installed", "mac", "desktop"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const [enabled, setEnabled] = useState<boolean>();
	const [handoff, setHandoff] = useState(desktopEnabled);
	function changeHandoff(on: boolean) {
		if (on) localStorage.setItem(desktopPreference, "on");
		else localStorage.removeItem(desktopPreference);
		setHandoff(on);
	}
	const [notice, setNotice] = useState<"conflict" | "denied" | "failed" | "sent">();
	const { overlap } = action;
	const access = held?.plain;
	useEffect(() => {
		if (!access) return;
		void overlap((ctx) => access.enabled({}, ctx)).then((result) => {
			if (result.kind === "done") setEnabled(result.value);
		});
	}, [access, overlap]);
	if (!owner) return <RowNote>{t("owner")}</RowNote>;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (!held) return null;
	const { publicKey, installed, mac } = held.data;
	const available = local || (addresses.kind === "ready" && addresses.held.data.host === location.origin);
	const enable = async () => {
		setNotice(undefined);
		const result = await action.run(async (ctx) => {
			const sub = await subscribe(publicKey);
			if (typeof sub === "string") return sub;
			return (await held.plain.enable(sub, ctx)) ? "sent" : "failed";
		});
		if (result.kind === "done") {
			setNotice(result.value);
			if (result.value === "sent") setEnabled(true);
		}
	};
	const disable = async () => {
		setNotice(undefined);
		await action.run(async (ctx) => {
			await held.plain.disable({}, ctx);
			setEnabled(false);
			changeHandoff(false);
			await unsubscribe(publicKey);
		});
	};
	return (
		<Stack align="stretch" gap="small">
			<RowHeading>{t("web")}</RowHeading>
			{native || !supported() ? (
				<RowNote>{t("browser")}</RowNote>
			) : !available ? (
				<RowNote>{t("host")}</RowNote>
			) : (
				<>
					<RowNote>{t("detail")}</RowNote>
					<Button disabled={action.pending || !publicKey || enabled === undefined} onClick={() => void enable()}>
						{enabled ? t("test") : t("enable")}
					</Button>
					{enabled && (
						<Button hierarchy="secondary" disabled={action.pending} onClick={() => void disable()}>
							{t("disable")}
						</Button>
					)}
					{notice && <RowNote>{t(notice)}</RowNote>}
					{enabled && held.data.desktop && macBrowser() && (
						<>
							<RowNote>{t("handoff")}</RowNote>
							<Button hierarchy="secondary" onClick={() => changeHandoff(!handoff)}>
								{handoff ? t("desktopOff") : t("desktopOn")}
							</Button>
						</>
					)}
				</>
			)}
			{(installed || mac) && (
				<>
					<RowHeading>{t("mac")}</RowHeading>
					<RowNote>{t("macNote")}</RowNote>
					<Button
						hierarchy="secondary"
						disabled={action.pending}
						onClick={() => void action.run((ctx) => held.plain.setMac({ enabled: !mac }, ctx))}
					>
						{mac ? t("off") : t("on")}
					</Button>
				</>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
