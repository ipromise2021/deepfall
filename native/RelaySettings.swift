import SwiftUI

struct RelayConfig: Codable {
    var enabled: Bool
    let baseURL: String
    let model: String
    let credential: String

    static let service = "app.deepfall.relay"
    static var file: URL { Setup.home.appendingPathComponent("relay.json") }

    static func load() -> Self? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Self.self, from: data)
    }

    func save() throws { try JSONEncoder().encode(self).write(to: Self.file, options: .atomic) }

    static func disable() throws {
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        var config = try JSONDecoder().decode(Self.self, from: Data(contentsOf: file))
        guard config.enabled else { return }
        config.enabled = false
        try config.save()
    }

    static func deleteKey(_ account: String) {
        Setup.run("/usr/bin/security", ["delete-generic-password", "-s", service, "-a", account])
    }
}

struct RelaySettings: View {
    @ObservedObject var settings: Settings
    @State private var saved: RelayConfig?
    @State private var endpoint = ""
    @State private var modelID = "deepseek-flash"
    @State private var key = ""
    @State private var note = ""

    var body: some View {
        Section {
            TextField("中转地址", text: $endpoint, prompt: Text("https://gateway.example/v1"))
            TextField("模型 ID", text: $modelID)
            SecureField("API Key", text: $key, prompt: Text(saved == nil ? "中转服务提供的 Key" : "留空可沿用同一地址的 Key"))
            if !note.isEmpty { Text(note).font(.caption).foregroundStyle(.secondary) }
            HStack {
                Button("保存并启用") { save() }
                    .disabled(endpoint.isEmpty || modelID.isEmpty || !settings.busy.isEmpty)
            }
        } header: { Text("第三方 API") } footer: {
            Text("支持 OpenAI Chat Completions 兼容接口。模型需支持图片和工具调用。启用后，任务指令和截图会发给该服务，语音转写仍使用官方服务。保存后后台会重启。")
                .font(.caption).foregroundStyle(.secondary)
        }
        .onAppear {
            saved = RelayConfig.load()
            endpoint = saved?.baseURL ?? ""
            modelID = saved?.model ?? "deepseek-flash"
        }
        .onDisappear { key = "" }
        .onReceive(NotificationCenter.default.publisher(for: NSWindow.willCloseNotification)) { notification in
            if notification.object as? NSWindow === settings.window { key = "" }
        }
    }

    private func save() {
        let address = endpoint.trimmingCharacters(in: .whitespacesAndNewlines)
        guard var url = URLComponents(string: address), url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased(), !host.isEmpty,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else {
            note = "请输入不含账号、参数或片段的 HTTPS 中转地址。"; return
        }
        url.scheme = "https"
        url.host = host
        while url.percentEncodedPath.hasSuffix("/") { url.percentEncodedPath.removeLast() }
        if url.percentEncodedPath.hasSuffix("/chat/completions") {
            url.percentEncodedPath.removeLast("/chat/completions".count)
        }
        guard let baseURL = url.url?.absoluteString else { note = "中转地址无效。"; return }
        let model = modelID.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !model.isEmpty, model.count <= 200, !model.contains(where: { $0.isWhitespace || $0.isNewline }),
              model.rangeOfCharacter(from: .controlCharacters) == nil else {
            note = "请输入服务商提供的模型 ID，内容不能含空格。"; return
        }
        let value = key.trimmingCharacters(in: .whitespacesAndNewlines)
        let credential: String
        if value.isEmpty {
            guard let saved, saved.baseURL == baseURL else { note = "请填写这个地址的 API Key。"; return }
            credential = saved.credential
        } else {
            guard value.count <= 2048, value.range(of: #"^[A-Za-z0-9._~+/-]+=*$"#, options: .regularExpression) != nil else {
                note = "API Key 格式无效，请完整粘贴。"; return
            }
            credential = UUID().uuidString
            guard Setup.run("/usr/bin/security", ["-i"], input: "add-generic-password -s \(RelayConfig.service) -a \(credential) -w \"\(value)\"\n") == 0,
                  Setup.run("/usr/bin/security", ["find-generic-password", "-s", RelayConfig.service, "-a", credential]) == 0 else {
                note = "钥匙串保存失败，请重试。"; return
            }
        }
        let next = RelayConfig(enabled: true, baseURL: baseURL, model: model, credential: credential)
        do { try next.save() } catch {
            if !value.isEmpty { RelayConfig.deleteKey(credential) }
            note = "写入第三方 API 设置失败，请重试。"; return
        }
        if let previous = saved?.credential, previous != credential { RelayConfig.deleteKey(previous) }
        key = ""
        saved = next
        endpoint = baseURL
        modelID = model
        restart()
    }

    private func restart() {
        note = "设置已保存，正在重启后台。"
        settings.setup.keepAccount = true
        settings.restart()
    }
}
