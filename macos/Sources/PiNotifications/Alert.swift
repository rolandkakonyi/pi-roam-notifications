import Foundation
import UserNotifications

enum Destination: Equatable {
    static let bundleID = "com.earendil.pi-roam"

    case app
    case link(URL)
    case local(socket: String, request: String)

    init(content: UNNotificationContent) throws {
        if let socket = content.userInfo["socket"] as? String,
           let request = content.userInfo["request"] as? String {
            try self.init(socket, request: request)
            return
        }
        guard let value = content.userInfo["url"] else {
            self = .app
            return
        }
        guard let link = value as? String else { throw HelperError.invalidLink }
        try self.init(link)
    }

    init(_ value: String, request: String = "") throws {
        if value.hasPrefix("/"), value.hasSuffix("/server.sock") {
            self = .local(socket: value, request: request)
            return
        }
        guard let parts = URLComponents(string: value),
              parts.scheme == Self.bundleID, parts.host == "open",
              parts.user == nil, parts.password == nil, parts.port == nil,
              let url = parts.url else {
            throw HelperError.invalidLink
        }
        self = .link(url)
    }
}

struct Alert {
    let id: String
    let title: String
    let body: String
    let destination: Destination
    let isTest: Bool

    init(arguments: [String]) throws {
        switch (arguments.first, arguments.count) {
        case ("notify", 4...5) where !arguments[1].isEmpty:
            id = arguments[1]
            title = arguments[2]
            body = arguments[3]
            destination = arguments.count == 5 ? try Destination(arguments[4], request: id) : .app
            isTest = false
        case ("test", 1...2):
            id = UUID().uuidString
            title = "Pi Notifications"
            body = "Click to open Pi Roam."
            destination = arguments.count == 2 ? try Destination(arguments[1]) : .app
            isTest = true
        default:
            throw HelperError.usage
        }
    }

    var request: UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        switch destination {
        case .app:
            break
        case .link(let url):
            content.userInfo = ["url": url.absoluteString]
        case .local(let socket, let request):
            content.userInfo = ["socket": socket, "request": request]
        }
        return UNNotificationRequest(identifier: id, content: content, trigger: nil)
    }

    func needsPrompt(for status: UNAuthorizationStatus) throws -> Bool {
        switch status {
        case .authorized:
            return false
        case .notDetermined:
            guard isTest else { throw HelperError.notAuthorized }
            return true
        default:
            throw HelperError.denied
        }
    }

    func send() async throws {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        if try needsPrompt(for: settings.authorizationStatus) {
            guard try await center.requestAuthorization(options: [.alert, .sound]) else {
                throw HelperError.denied
            }
        }
        try await center.add(request)
    }
}

enum HelperError: String, LocalizedError {
    case usage = "Usage: Pi Notifications notify <requestId> <title> <body> [url|socket] | test [url|socket]"
    case invalidLink = "Expected a com.earendil.pi-roam://open/ URL or an absolute server.sock path."
    case notAuthorized = "Run Pi Notifications test to request notification permission."
    case denied = "Enable Pi Notifications in System Settings > Notifications."

    var errorDescription: String? { rawValue }
}
