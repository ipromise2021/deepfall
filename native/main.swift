import AppKit
import Carbon
import CoreText
import ImageIO

// A nonactivating panel borrows keyboard focus only for explicit text entry.
final class Panel: NSPanel {
    var editing = false
    override var canBecomeKey: Bool { editing }
    override var canBecomeMain: Bool { false }
}

final class Entry: NSTextView {
    var submit: () -> Void = {}
    var cancel: () -> Void = {}
    override func keyDown(with e: NSEvent) {
        if !hasMarkedText() {
            switch Int(e.keyCode) {
            case kVK_Return, kVK_ANSI_KeypadEnter:
                if e.modifierFlags.contains(.shift) { insertNewlineIgnoringFieldEditor(nil) }
                else { submit() }
                return
            case kVK_Escape: cancel(); return
            default: break
            }
        }
        super.keyDown(with: e)
    }
    override func performKeyEquivalent(with e: NSEvent) -> Bool {
        if e.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command {
            switch e.charactersIgnoringModifiers {
            case "v": pasteAsPlainText(nil)
            case "c": copy(nil)
            case "x": cut(nil)
            case "a": selectAll(nil)
            case "z": undoManager?.undo()
            default: return super.performKeyEquivalent(with: e)
            }
            return true
        }
        return super.performKeyEquivalent(with: e)
    }
}

final class Deepfall: NSObject, NSApplicationDelegate {
    let panel = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    let glass = NSVisualEffectView()
    let tray = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    let blue = NSColor(srgbRed: 0.28, green: 0.87, blue: 1, alpha: 1)
    let title = NSButton(), gear = NSButton(), hide = NSButton(), stop = NSButton(), change = NSButton()
    let send = NSButton(), copy = NSButton(), dismiss = NSButton()
    let input = Entry(), caption = NSTextView()
    let box = NSScrollView(), transcript = NSScrollView()
    var phase = "ready", detail = "", reply = "", shortcut = ""
    var blocked = [[String: String]]()
    var hidden = false, showReply = false, error = false
    var timer: Timer?
    var previous: NSRunningApplication?
    var front: NSRunningApplication?
    var hotkey: EventHotKeyRef?
    var handler: EventHandlerRef?

    func emit(_ action: String, text: String? = nil, id: String? = nil) {
        var message = ["action": action]
        message["text"] = text
        message["id"] = id
        guard var data = try? JSONSerialization.data(withJSONObject: message) else { return }
        data.append(10)
        try? FileHandle.standardOutput.write(contentsOf: data)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        panel.level = .statusBar
        panel.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = true
        panel.isReleasedWhenClosed = false
        panel.contentView = glass
        glass.appearance = NSAppearance(named: .darkAqua)
        glass.state = .active
        glass.blendingMode = .behindWindow
        glass.material = .hudWindow
        glass.wantsLayer = true
        glass.layer?.cornerCurve = .continuous
        glass.layer?.masksToBounds = true
        // Keep a readable base over light desktops and busy document windows.
        let shade = NSView(frame: glass.bounds)
        shade.wantsLayer = true
        shade.autoresizingMask = [.width, .height]
        shade.layer?.backgroundColor = NSColor(srgbRed:0.038, green:0.063, blue:0.094, alpha:0.71).cgColor
        glass.addSubview(shade)
        glass.layer?.borderWidth = 1
        glass.layer?.borderColor = NSColor.white.withAlphaComponent(0.15).cgColor

        func button(_ b: NSButton, _ icon: String?, _ label: String, _ action: Selector, _ tint: NSColor = .white) {
            b.isBordered = false
            b.focusRingType = .none
            b.font = .systemFont(ofSize: 13, weight: .medium)
            b.contentTintColor = tint
            b.target = self
            b.action = action
            b.toolTip = label
            b.setAccessibilityLabel(label)
            if let icon {
                b.image = NSImage(systemSymbolName: icon, accessibilityDescription: label)
                b.imagePosition = .imageOnly
            } else {
                b.title = label
                b.wantsLayer = true
                b.layer?.backgroundColor = tint.withAlphaComponent(0.13).cgColor
                b.layer?.cornerRadius = 12
            }
            glass.addSubview(b)
        }
        button(title, "waveform", "输入指令", #selector(edit), blue)
        title.symbolConfiguration = .init(pointSize: 16, weight: .semibold)
        title.imagePosition = .imageLeading
        title.alignment = .left
        button(change, nil, "改口", #selector(edit), blue)
        button(stop, nil, "停止", #selector(stopNow), .systemRed)
        button(gear, "slider.horizontal.3", "设置", #selector(menu(_:)))
        button(hide, "chevron.up", "收起或隐藏", #selector(collapse))
        button(send, "arrow.up.circle.fill", "发送，换行用 ⇧ 回车", #selector(submit), blue)
        send.symbolConfiguration = .init(pointSize: 21, weight: .medium)
        button(copy, "doc.on.doc", "复制回复", #selector(copyReply))
        button(dismiss, "xmark", "关闭回复", #selector(closeReply))
        for (scroll, text) in [(box, input as NSTextView), (transcript, caption)] {
            scroll.drawsBackground = false
            scroll.hasVerticalScroller = true
            scroll.autohidesScrollers = true
            scroll.scrollerStyle = .overlay
            scroll.borderType = .noBorder
            text.isRichText = false
            text.isHorizontallyResizable = false
            text.isVerticallyResizable = true
            text.autoresizingMask = [.width]
            text.textContainer?.widthTracksTextView = true
            text.drawsBackground = false
            text.textColor = .white
            text.font = .systemFont(ofSize: 15)
            text.textContainerInset = NSSize(width: 5, height: 6)
            scroll.documentView = text
            glass.addSubview(scroll)
        }
        caption.isEditable = false
        caption.isSelectable = false
        input.isAutomaticQuoteSubstitutionEnabled = false
        input.isAutomaticDashSubstitutionEnabled = false
        input.isAutomaticTextReplacementEnabled = false
        input.isAutomaticSpellingCorrectionEnabled = false
        input.allowsUndo = true
        input.insertionPointColor = blue
        input.setAccessibilityLabel("输入电脑操作指令")
        input.submit = { [weak self] in self?.submit() }
        input.cancel = { [weak self] in self?.finishEditing(); self?.render() }
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor.white.withAlphaComponent(0.09).cgColor
        box.layer?.cornerRadius = 10

        tray.button?.image = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Deepfall")
        tray.button?.target = self
        tray.button?.action = #selector(menu(_:))
        registerShortcut()
        tray.button?.toolTip = "Deepfall  " + shortcut
        render()
        emit("ready")
        // The user's own target: the last regular app in front that is neither
        // Deepfall nor an app whose process chain hosts Deepfall (terminal, IDE).
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification,
                                                          object: nil, queue: .main) { [weak self] note in
            guard let self, let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                  self.eligible(app) else { return }
            self.front = app
            self.context()
        }
        if let app = NSWorkspace.shared.frontmostApplication, eligible(app) { front = app }
        context()
        // DSH discovers stopped applications by their unlocalized bundle name.
        // Translate names locally. Only DSH may resolve, approve or open a target.
        DispatchQueue.global(qos: .utility).async {
            let fm = FileManager.default
            var names = [String: String]()
            var catalog = [String: (name: String, aliases: Set<String>)]()
            for dir in fm.urls(for: .applicationDirectory, in: [.systemDomainMask, .localDomainMask, .userDomainMask]) {
                guard let entries = fm.enumerator(at: dir, includingPropertiesForKeys: nil,
                        options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { continue }
                for case let url as URL in entries where url.pathExtension.lowercased() == "app" {
                    entries.skipDescendants()
                    guard let bundle = Bundle(url: url), let id = bundle.bundleIdentifier else { continue }
                    var aliases: Set<String> = [url.deletingPathExtension().lastPathComponent]
                    for key in ["CFBundleDisplayName", "CFBundleName"] {
                        if let plain = bundle.object(forInfoDictionaryKey: key) as? String, !plain.isEmpty { aliases.insert(plain) }
                    }
                    var local = FileManager.default.displayName(atPath: url.path)
                    if local.lowercased().hasSuffix(".app") { local = String(local.dropLast(4)) }
                    aliases.insert(local)
                    for key in ["CFBundleDisplayName", "CFBundleName"] {
                        let name = bundle.localizedString(forKey:key, value:nil, table:"InfoPlist",
                            localizations:[Locale.Language(identifier:"zh-Hans")])
                        guard name != key, name.range(of:"[一-龥]", options:.regularExpression) != nil else { continue }
                        names[name] = (names[name] ?? id) == id ? id : ""
                        aliases.insert(name)
                        local = name
                    }
                    if catalog[id] == nil { catalog[id] = (local, aliases) }
                }
            }
            let apps = catalog.map { ["id": $0.key, "name": $0.value.name, "aliases": Array($0.value.aliases)] as [String: Any] }
                .sorted { ($0["name"] as! String).localizedStandardCompare($1["name"] as! String) == .orderedAscending }
            let aliases = names.filter { !$0.value.isEmpty }
            DispatchQueue.main.async {
                if let data = try? JSONSerialization.data(withJSONObject: aliases) {
                    self.emit("names", text:String(decoding:data, as:UTF8.self))
                }
                if let data = try? JSONSerialization.data(withJSONObject: apps) {
                    self.emit("apps", text:String(decoding:data, as:UTF8.self))
                }
            }
        }
        DispatchQueue.global(qos: .userInitiated).async {
            while let line = readLine() {
                DispatchQueue.main.async { self.receive(line) }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
    }

    lazy var hosts: Set<pid_t> = {
        var pids = Set<pid_t>(), pid = getpid()
        while pid > 1, pids.insert(pid).inserted {
            var info = kinfo_proc(), size = MemoryLayout<kinfo_proc>.stride
            var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, pid]
            guard sysctl(&mib, 4, &info, &size, nil, 0) == 0, size > 0 else { break }
            pid = info.kp_eproc.e_ppid
        }
        return pids
    }()
    func eligible(_ app: NSRunningApplication) -> Bool {
        app.activationPolicy == .regular && app.bundleIdentifier != nil && !hosts.contains(app.processIdentifier)
    }
    // Front-to-back regular windows need no screen recording permission for
    // owner fields. Sent ahead of a submit through the same ordered pipe.
    func context() {
        let describe = { (app: NSRunningApplication) -> [String: Any] in
            ["name": app.localizedName ?? app.bundleIdentifier ?? "", "id": app.bundleIdentifier ?? "", "pid": Int(app.processIdentifier)] }
        var order = [[String: Any]](), seen = Set<pid_t>()
        let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        for w in windows where (w[kCGWindowLayer as String] as? Int) == 0 && order.count < 5 {
            guard let pid = w[kCGWindowOwnerPID as String] as? pid_t, seen.insert(pid).inserted,
                  let app = NSRunningApplication(processIdentifier: pid), eligible(app) else { continue }
            order.append(describe(app))
        }
        if let front, front.isTerminated { self.front = nil }
        send(["frontmost": front.map { describe($0) as Any } ?? NSNull(), "order": order] as [String: Any], as: "context")
    }

    func registerShortcut() {
        var event = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let status = InstallEventHandler(GetApplicationEventTarget(), { _, event, data in
            guard let event, let data else { return OSStatus(eventNotHandledErr) }
            var id = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                              nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
            guard id.signature == 0x44464C4C else { return OSStatus(eventNotHandledErr) }
            let controller = Unmanaged<Deepfall>.fromOpaque(data).takeUnretainedValue()
            DispatchQueue.main.async { controller.edit() }
            return noErr
        }, 1, &event, Unmanaged.passUnretained(self).toOpaque(), &handler)
        guard status == noErr else { return }
        for (flags, label) in [(optionKey, "⌥ 空格"), (optionKey | controlKey, "⌃⌥ 空格")] {
            if RegisterEventHotKey(UInt32(kVK_Space), UInt32(flags), EventHotKeyID(signature: 0x44464C4C, id: 1),
                                   GetApplicationEventTarget(), 0, &hotkey) == noErr {
                shortcut = label
                break
            }
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let hotkey { UnregisterEventHotKey(hotkey) }
        if let handler { RemoveEventHandler(handler) }
        NSStatusBar.system.removeStatusItem(tray)
    }

    func applicationDidChangeScreenParameters(_ notification: Notification) { render() }

    @objc func edit() {
        hidden = false
        if !panel.editing {
            if phase == "active" { emit("pause") }
            previous = NSWorkspace.shared.frontmostApplication
            panel.editing = true
        }
        render()
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(input)
    }

    func finishEditing() {
        guard panel.editing else { return }
        panel.makeFirstResponder(nil)
        panel.editing = false
        panel.orderOut(nil)
        if NSApp.isActive, let previous, previous.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            previous.activate(options: [])
        }
        previous = nil
    }

    @objc func submit() {
        let text = input.string
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        input.string = ""
        input.undoManager?.removeAllActions()
        showReply = false
        finishEditing()
        render()
        context()
        emit("submit", text: text)
    }

    @objc func stopNow() { emit("stop") }
    @objc func collapse() {
        if panel.editing { finishEditing() }
        else if showReply { showReply = false }
        else { hidden = true }
        render()
    }
    @objc func copyReply() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(reply, forType: .string)
    }
    @objc func closeReply() { showReply = false; render() }
    @objc func menu(_ sender: NSButton) {
        let menu = NSMenu()
        func item(_ label: String, _ action: String) -> NSMenuItem {
            let row = menu.addItem(withTitle: label, action: #selector(choose(_:)), keyEquivalent: "")
            row.representedObject = action
            row.target = self
            return row
        }
        _ = item("输入指令   " + shortcut, "edit")
        if !reply.isEmpty { _ = item("查看最近回复", "reply") }
        if phase == "paused" { _ = item("继续会话", "resume") }
        if phase == "active" { _ = item("停止当前任务", "stop") }
        menu.addItem(.separator())
        menu.addItem(blockMenu())
        _ = item("隐藏悬浮窗", "hide")
        menu.addItem(.separator())
        _ = item("结束对话", "disable")
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: sender.isFlipped ? sender.bounds.height + 5 : -5), in: sender)
    }

    // The user's own block list. Empty means every application may be operated.
    func blockMenu() -> NSMenuItem {
        let root = NSMenuItem(title: blocked.isEmpty ? "禁止名单" : "禁止名单（\(blocked.count)）", action: nil, keyEquivalent: "")
        let sub = NSMenu()
        func row(_ title: String, _ selector: Selector?, _ value: Any? = nil) -> NSMenuItem {
            let item = sub.addItem(withTitle: title, action: selector, keyEquivalent: "")
            item.target = self
            item.representedObject = value
            return item
        }
        if blocked.isEmpty { row("当前为空，默认允许所有应用", nil).isEnabled = false }
        else {
            row("点按即可移除", nil).isEnabled = false
            for app in blocked { _ = row("✕ " + (app["name"] ?? ""), #selector(unblock(_:)), app) }
        }
        sub.addItem(.separator())
        let running = NSMenuItem(title: "添加正在运行的应用", action: nil, keyEquivalent: "")
        let list = NSMenu()
        let own = ProcessInfo.processInfo.processIdentifier
        let apps = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular && $0.processIdentifier != own && $0.bundleIdentifier != nil }
            .sorted { ($0.localizedName ?? "").localizedStandardCompare($1.localizedName ?? "") == .orderedAscending }
        for app in apps where !blocked.contains(where: { $0["id"] == app.bundleIdentifier }) {
            let item = list.addItem(withTitle: app.localizedName ?? app.bundleIdentifier!, action: #selector(block(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = ["name": app.localizedName ?? app.bundleIdentifier!, "id": app.bundleIdentifier!]
        }
        running.submenu = list
        running.isEnabled = !list.items.isEmpty
        sub.addItem(running)
        _ = row("从应用程序文件夹选择…", #selector(pickApp))
        root.submenu = sub
        return root
    }
    @objc func block(_ sender: NSMenuItem) { send(sender.representedObject, as: "block") }
    @objc func unblock(_ sender: NSMenuItem) { send(sender.representedObject, as: "unblock") }
    func send(_ value: Any?, as action: String) {
        guard let value, let data = try? JSONSerialization.data(withJSONObject: value) else { return }
        emit(action, text: String(decoding: data, as: UTF8.self))
    }
    @objc func pickApp() {
        let picker = NSOpenPanel()
        picker.title = "选择要禁止 Deepfall 操作的应用"
        picker.prompt = "加入禁止名单"
        picker.allowedContentTypes = [.application]
        picker.allowsMultipleSelection = true
        picker.canChooseDirectories = false
        picker.directoryURL = URL(fileURLWithPath: "/Applications")
        NSApp.activate()
        guard picker.runModal() == .OK else { return }
        for url in picker.urls {
            guard let bundle = Bundle(url: url), let id = bundle.bundleIdentifier else { continue }
            var name = FileManager.default.displayName(atPath: url.path)
            if name.lowercased().hasSuffix(".app") { name = String(name.dropLast(4)) }
            send(["name": name, "id": id], as: "block")
        }
    }

    @objc func choose(_ sender: NSMenuItem) {
        guard let action = sender.representedObject as? String else { return }
        switch action {
        case "edit": edit()
        case "reply": hidden = false; showReply = true; render()
        case "hide": finishEditing(); hidden = true; render()
        case "disable": finishEditing(); input.string = ""; showReply = false; render(); emit(action)
        default: emit(action)
        }
    }

    func receive(_ line: String) {
        guard let data = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
              let type = data["type"] as? String else { return }
        let text = data["text"] as? String ?? ""
        switch type {
        case "status":
            phase = data["phase"] as? String ?? phase
            detail = data["detail"] as? String ?? ""
        case "show": edit(); return
        case "reply", "error":
            timer?.invalidate()
            error = type == "error"
            if error && detail == "连接 DeepSeek Flash…" { phase = "off" }
            reply = text
            showReply = !reply.isEmpty
            if showReply {
                timer = Timer.scheduledTimer(withTimeInterval: 24, repeats: false) { [weak self] _ in
                    self?.closeReply()
                }
            }
        case "blocklist":
            blocked = (data["apps"] as? [[String: Any]] ?? []).map { app in
                var row = ["name": app["name"] as? String ?? ""]
                row["id"] = app["id"] as? String
                return row
            }
            return
        case "quit": NSApp.terminate(nil); return
        default: return
        }
        render()
    }

    func render() {
        guard !hidden, let screen = panel.screen ?? NSScreen.main else { panel.orderOut(nil); return }
        let editing = panel.editing
        let running = phase == "active" || phase == "stopping" || phase == "blocked"
        let showText = showReply
        let text = reply
        let width: CGFloat = editing || showText ? 486 : (running ? 352 : 274)
        let maxHeight: CGFloat = 154
        let textWidth = width - 74
        let changed = showText && caption.string != text
        var contentHeight: CGFloat = 0
        if showText, let layout = caption.layoutManager, let container = caption.textContainer {
            caption.setFrameSize(NSSize(width: textWidth + 20, height: caption.frame.height))
            if changed { caption.string = text }
            caption.textColor = error ? .systemOrange : .white
            layout.ensureLayout(for: container)
            contentHeight = ceil(layout.usedRect(for: container).height) + 16
        }
        let captionHeight = showText ? max(44, min(maxHeight, contentHeight)) : 0
        let footer: CGFloat = 6
        let extra: CGFloat = showText ? captionHeight + footer : 0
        let inputHeight: CGFloat = editing ? 65 : 0
        let height = 44 + inputHeight + extra
        let safeTop = min(screen.frame.maxY - screen.safeAreaInsets.top, screen.visibleFrame.maxY)
        let frame = NSRect(x: round(screen.frame.midX - width / 2), y: safeTop - 9 - height, width: width, height: height)
        if frame != panel.frame { panel.setFrame(frame, display: false) }
        glass.layer?.cornerRadius = height > 44 ? 19 : 22
        let status = ["ready": shortcut.isEmpty ? "输入指令" : shortcut, "active": "执行中", "stopping": "正在停止",
                      "blocked": "请检查", "paused": "已暂停", "off": shortcut.isEmpty ? "输入指令" : shortcut]
        let label = editing ? "输入指令" : (status[phase] ?? "已就绪")
        let tint: NSColor = phase == "blocked" ? .systemOrange : blue
        let symbol = (["active": "waveform", "paused": "pause.circle.fill",
            "stopping": "hourglass", "blocked": "exclamationmark.circle.fill"][phase] ?? "water.waves")
        title.image = NSImage(systemSymbolName: symbol, accessibilityDescription: label)
        title.contentTintColor = tint
        let heading = NSMutableAttributedString(string: "  Deepfall", attributes: [
            .font: NSFont.systemFont(ofSize: 14, weight: .semibold), .foregroundColor: NSColor.white])
        heading.append(NSAttributedString(string: "   " + label, attributes: [
            .font: NSFont.systemFont(ofSize: 12, weight: .medium), .foregroundColor: running ? tint : NSColor.white.withAlphaComponent(0.83)]))
        title.attributedTitle = heading
        title.setAccessibilityLabel("输入指令")
        title.toolTip = detail.isEmpty ? "输入指令  " + shortcut : detail
        gear.contentTintColor = NSColor.white.withAlphaComponent(0.88)
        gear.toolTip = blocked.isEmpty ? "设置" : "设置 · 禁止名单 \(blocked.count) 个应用"
        let y = height - 36
        title.frame = NSRect(x: 15, y: y, width: width - (running ? 196 : 88), height: 28)
        gear.frame = NSRect(x: width - 64, y: y, width: 28, height: 28)
        hide.frame = NSRect(x: width - 36, y: y, width: 28, height: 28)
        change.isHidden = !running || editing
        stop.isHidden = !running
        change.frame = NSRect(x: width - 174, y: y + 1, width: 48, height: 26)
        stop.frame = NSRect(x: width - 120, y: y + 1, width: 48, height: 26)
        box.isHidden = !editing
        send.isHidden = !editing
        if editing {
            box.frame = NSRect(x: 10, y: extra + 9, width: width - 61, height: 55)
            input.minSize = box.contentSize
            input.setFrameSize(NSSize(width: box.contentSize.width, height: max(input.frame.height, box.contentSize.height)))
            send.frame = NSRect(x: width - 46, y: extra + 19, width: 36, height: 35)
        }
        transcript.isHidden = !showText
        copy.isHidden = !showText
        dismiss.isHidden = copy.isHidden
        if showText {
            transcript.frame = NSRect(x: 10, y: footer, width: textWidth + 20, height: captionHeight)
            caption.minSize = transcript.contentSize
            caption.setFrameSize(NSSize(width: transcript.contentSize.width, height: max(contentHeight, captionHeight)))
            if changed {
                caption.scroll(NSPoint(x: 0, y: max(0, contentHeight - captionHeight)))
            }
            dismiss.frame = NSRect(x: width - 37, y: extra - 23, width: 23, height: 22)
            copy.frame = NSRect(x: width - 37, y: extra - 46, width: 23, height: 22)
        }
        if !panel.isVisible { panel.orderFrontRegardless() }
    }
}

// Offline image helper: `grid in out` keeps the pixel size and labels the
// window's 0-999 relative coordinates; `zoom in out x1 y1 x2 y2` enlarges
// that region and still labels original window coordinates. No app or window.
func mark(_ a: [String]) -> Int32 {
    func fail(_ s: String) -> Int32 { FileHandle.standardError.write(Data((s + "\n").utf8)); return 2 }
    let zoom = a[0] == "zoom"
    guard a.count == (zoom ? 7 : 3) else { return fail("用法：grid 输入 输出 | zoom 输入 输出 x1 y1 x2 y2") }
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return fail("无法读取图片。") }
    var r = [0.0, 0.0, 1000.0, 1000.0]
    if zoom {
        let n = a[3...6].compactMap { Int($0) }
        guard n.count == 4, n.allSatisfy({ (0...999).contains($0) }), n[2] > n[0], n[3] > n[1] else {
            return fail("区域须为 0～999 的整数，且 x2>x1、y2>y1。")
        }
        r = n.map(Double.init)
    }
    let W = Double(image.width), H = Double(image.height)
    let crop = CGRect(x: r[0] / 1000 * W, y: r[1] / 1000 * H, width: (r[2] - r[0]) / 1000 * W,
                      height: (r[3] - r[1]) / 1000 * H).integral
    guard let part = zoom ? image.cropping(to: crop) : image else { return fail("无法裁切。") }
    let scale = zoom ? 1280 / Double(max(part.width, part.height)) : 1
    let w = zoom ? Int((Double(part.width) * scale).rounded()) : image.width
    let h = zoom ? Int((Double(part.height) * scale).rounded()) : image.height
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!,
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return fail("无法绘图。") }
    ctx.interpolationQuality = .high
    ctx.draw(part, in: CGRect(x: 0, y: 0, width: w, height: h))
    // Window coordinate -> output pixel (x from left, y from top).
    let px = { (v: Double) in (v - r[0]) / (r[2] - r[0]) * Double(w) }
    let py = { (v: Double) in (v - r[1]) / (r[3] - r[1]) * Double(h) }
    let fs = max(12, Double(min(w, h)) / 42), line = max(1, fs / 12)
    let font = CTFontCreateWithName("Menlo-Bold" as CFString, fs, nil)
    func label(_ text: String, _ x: Double, _ y: Double) {
        let s = NSAttributedString(string: text, attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(red: 1, green: 0.95, blue: 0.2, alpha: 1)])
        let ct = CTLineCreateWithAttributedString(s)
        let tw = CTLineGetTypographicBounds(ct, nil, nil, nil), pad = fs * 0.2
        let bx = min(max(0, x - tw / 2 - pad), Double(w) - tw - pad * 2)
        let by = min(max(0, y - fs * 0.6 - pad), Double(h) - fs * 1.2 - pad * 2)
        ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 0.78))
        ctx.fill(CGRect(x: bx, y: Double(h) - by - fs * 1.2 - pad * 2, width: tw + pad * 2, height: fs * 1.2 + pad * 2))
        ctx.textPosition = CGPoint(x: bx + pad, y: Double(h) - by - pad - fs * 0.95)
        CTLineDraw(ct, ctx)
    }
    func ticks(_ lo: Double, _ hi: Double) -> [Double] {
        let step = [1.0, 2, 5, 10, 20, 25, 50, 100].first { (hi - lo) / $0 <= 10 } ?? 100
        return stride(from: (lo / step).rounded(.up) * step, through: min(hi, 999), by: step).filter { zoom || $0 > 0 }
    }
    let xs = ticks(r[0], r[2]), ys = ticks(r[1], r[3])
    ctx.setStrokeColor(CGColor(red: 1, green: 0, blue: 0.55, alpha: 0.38))
    ctx.setLineWidth(line)
    for v in xs { ctx.move(to: CGPoint(x: px(v), y: 0)); ctx.addLine(to: CGPoint(x: px(v), y: Double(h))) }
    for v in ys { ctx.move(to: CGPoint(x: 0, y: Double(h) - py(v))); ctx.addLine(to: CGPoint(x: Double(w), y: Double(h) - py(v))) }
    ctx.strokePath()
    for v in xs { label(String(Int(v)), px(v), 0) }
    for v in ys where py(v) > fs * 1.8 { label(String(Int(v)), 0, py(v)) }
    if zoom {
        // Thumbnail of the whole window with the cropped region in red.
        let tw = Double(w) * 0.24, th = tw * H / W, m = fs * 0.5
        let box = CGRect(x: Double(w) - tw - m, y: m, width: tw, height: th)
        ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
        ctx.fill(box.insetBy(dx: -line * 2, dy: -line * 2))
        ctx.draw(image, in: box)
        ctx.setStrokeColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1))
        ctx.setLineWidth(line * 2)
        ctx.stroke(CGRect(x: box.minX + r[0] / 1000 * tw, y: box.minY + (1000 - r[3]) / 1000 * th,
                          width: max(3, (r[2] - r[0]) / 1000 * tw), height: max(3, (r[3] - r[1]) / 1000 * th)))
    }
    guard let out = ctx.makeImage(),
          let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, "public.png" as CFString, 1, nil) else {
        return fail("无法写出图片。")
    }
    CGImageDestinationAddImage(dest, out, nil)
    return CGImageDestinationFinalize(dest) ? 0 : fail("无法写出图片。")
}

if CommandLine.arguments.count > 1, ["grid", "zoom"].contains(CommandLine.arguments[1]) {
    exit(mark(Array(CommandLine.arguments.dropFirst())))
}

signal(SIGPIPE, SIG_IGN)
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let controller = Deepfall()
app.delegate = controller
app.run()
