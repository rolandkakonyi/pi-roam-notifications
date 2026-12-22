import Foundation

enum LocalClick {
    static func send(socket: String, request: String) throws {
        let line = try JSONSerialization.data(withJSONObject: [
            "kind": "command", "name": "pi-notifications-open", "args": request
        ]) + Data([0x0a])
        // Use the short relative name: a Pi data directory can exceed sockaddr_un's path limit.
        let client = Process()
        client.executableURL = URL(fileURLWithPath: "/usr/bin/nc")
        client.currentDirectoryURL = URL(fileURLWithPath: socket).deletingLastPathComponent()
        client.arguments = ["-w", "2", "-U", "server.sock"]
        let input = Pipe()
        let output = Pipe()
        client.standardInput = input
        client.standardOutput = output
        try input.fileHandleForWriting.write(contentsOf: line)
        try input.fileHandleForWriting.close()
        try client.run()
        let reply = try output.fileHandleForReading.readToEnd() ?? Data()
        client.waitUntilExit()
        let result = try JSONSerialization.jsonObject(with: reply) as? [String: Any]
        guard result?["kind"] as? String == "answer", result?["value"] as? Bool == true else {
            throw CocoaError(.fileReadUnknown)
        }
    }
}
