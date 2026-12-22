import AppKit
import UserNotifications

@main
final class App: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    private let alert: Alert?

    private init(alert: Alert?) {
        self.alert = alert
    }

    static func main() {
        let arguments = Array(CommandLine.arguments.dropFirst())
        do {
            let alert = arguments.isEmpty ? nil : try Alert(arguments: arguments)
            let app = NSApplication.shared
            let delegate = App(alert: alert)
            app.delegate = delegate
            UNUserNotificationCenter.current().delegate = delegate
            withExtendedLifetime(delegate) { app.run() }
        } catch {
            fail(error)
        }
    }

    private static func fail(_ error: Error) -> Never {
        FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
        exit(EXIT_FAILURE)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let alert else {
            // Launch Services starts us without CLI arguments on a cold click.
            // Allow time for the response, but never leave a resident helper.
            DispatchQueue.main.asyncAfter(deadline: .now() + 10) { NSApp.terminate(nil) }
            return
        }
        Task {
            do {
                try await alert.send()
                exit(EXIT_SUCCESS)
            } catch {
                Self.fail(error)
            }
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler completion: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completion([.banner, .list, .sound])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier else { return }
        let content = response.notification.request.content
        guard let destination = try? Destination(content: content) else { return }
        let workspace = NSWorkspace.shared
        switch destination {
        case .link(let url):
            workspace.open(url)
        case .app, .local:
            if let app = workspace.urlForApplication(withBundleIdentifier: Destination.bundleID) {
                // Opening the .app as a file triggers App Management. Launch it without a document
                // so a running Pi Roam also receives a reopen event when its window is closed.
                do {
                    try await workspace.openApplication(at: app, configuration: .init())
                } catch {
                    NSLog("Pi Notifications: cannot open Pi Roam: %@", error.localizedDescription)
                }
            }
            if case .local(let socket, let request) = destination {
                do {
                    try LocalClick.send(socket: socket, request: request)
                } catch {
                    NSLog("Pi Notifications: local Inbox routing failed: %@", error.localizedDescription)
                }
            }
        }
    }
}
