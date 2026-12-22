import Foundation
import Testing
import UserNotifications
@testable import PiNotifications

private let notify = ["notify", "request-id", "Inbox request", "Review this?"]
private let link = "com.earendil.pi-roam://open/path?item=a%20b"

@Test func onlyTestCanPrompt() throws {
    let normal = try Alert(arguments: notify)
    let test = try Alert(arguments: ["test"])
    #expect(throws: HelperError.notAuthorized) { try normal.needsPrompt(for: .notDetermined) }
    #expect(try test.needsPrompt(for: .notDetermined))
    for alert in [normal, test] {
        #expect(try !alert.needsPrompt(for: .authorized))
        #expect(throws: HelperError.denied) { try alert.needsPrompt(for: .denied) }
    }
}

@Test func immediateNotificationRetainsClickTarget() throws {
    let request = try Alert(arguments: notify + [link]).request
    #expect(request.identifier == "request-id")
    #expect(request.content.title == "Inbox request")
    #expect(request.content.body == "Review this?")
    #expect(request.trigger == nil)
    #expect(request.content.userInfo["url"] as? String == link)
    let target = try #require(URL(string: link))
    #expect(try Destination(content: request.content) == .link(target))
}

@Test func localClickPreservesServerAndRequest() throws {
    let path = "/Users/owner/Library/Application Support/Pi/pis/default/server.sock"
    let question = try Alert(arguments: notify + [path])
    #expect(try Destination(content: question.request.content) == .local(socket: path, request: "request-id"))
    let test = try Alert(arguments: ["test", path])
    #expect(try Destination(content: test.request.content) == .local(socket: path, request: ""))
}

@Test func optionalLink() throws {
    for arguments in [notify, ["test"]] {
        let alert = try Alert(arguments: arguments)
        #expect(try Destination(content: alert.request.content) == .app)
        let linked = try Alert(arguments: arguments + [link])
        #expect(linked.request.content.userInfo["url"] as? String == link)
    }
}

@Test(arguments: ["", "https://open/path", "com.earendil.pi-roam://open.example/path",
                  "com.earendil.pi-roam://user@open/path", "com.earendil.pi-roam://open:42/path"])
func invalidLinksAreNotAnAppFallback(value: String) {
    let content = UNMutableNotificationContent()
    content.userInfo = ["url": value]
    #expect(throws: HelperError.invalidLink) { try Destination(content: content) }
    for arguments in [notify, ["test"]] {
        #expect(throws: HelperError.invalidLink) { try Alert(arguments: arguments + [value]) }
    }
}

@Test func invalidArguments() {
    for arguments in [["notify"], ["notify", "", "title", "body"], ["test", link, link], ["send"]] {
        #expect(throws: HelperError.usage) { try Alert(arguments: arguments) }
    }
}
