import AppKit
import AVFoundation
import Carbon
import CoreText
import ImageIO
import Vision

// A nonactivating panel borrows keyboard focus only for explicit text entry.
final class Panel: NSPanel {
    var editing = false, recording = false
    override var canBecomeKey: Bool { editing || recording }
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

// One recording held in memory as 16 kHz mono 16-bit PCM, the canonical WAV
// DSH's speech service accepts; written to a 0600 temp file only when sent.
final class Voice {
    static let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
    static let limit = 115 * 32000
    let engine = AVAudioEngine()
    var pcm = Data()

    // The converter keeps its resampler state from one buffer to the next.
    static func convert(_ buffer: AVAudioPCMBuffer, _ converter: AVAudioConverter) -> Data {
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * 16000 / buffer.format.sampleRate) + 64
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return Data() }
        var fed = false
        _ = converter.convert(to: out, error: nil) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buffer
        }
        return out.int16ChannelData.map { Data(bytes: $0[0], count: Int(out.frameLength) * 2) } ?? Data()
    }
    func start(full: @escaping () -> Void) throws {
        let input = engine.inputNode, source = input.outputFormat(forBus: 0)
        guard source.sampleRate > 0, let converter = AVAudioConverter(from: source, to: Voice.format) else { throw CocoaError(.featureUnsupported) }
        converter.downmix = true
        input.installTap(onBus: 0, bufferSize: 4096, format: source) { [weak self] buffer, _ in
            let data = Voice.convert(buffer, converter)
            DispatchQueue.main.async {
                guard let self, self.engine.isRunning else { return }
                self.pcm.append(data)
                if self.pcm.count >= Voice.limit { full() }
            }
        }
        engine.prepare()
        try engine.start()
    }
    // Releases the microphone; nothing is written when discarded or under 0.3 s.
    func stop(discard: Bool = false) -> String? {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        return discard || pcm.count < 9600 ? nil : Voice.write(pcm.prefix(Voice.limit))
    }
    static func write(_ pcm: Data) -> String? {
        var wav = Data()
        func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { wav.append(contentsOf: $0) } }
        wav.append(contentsOf: Array("RIFF".utf8)); put(UInt32(36 + pcm.count)); wav.append(contentsOf: Array("WAVEfmt ".utf8))
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(16000)); put(UInt32(32000)); put(UInt16(2)); put(UInt16(16))
        wav.append(contentsOf: Array("data".utf8)); put(UInt32(pcm.count))
        let path = NSTemporaryDirectory() + "deepfall-voice-\(UUID().uuidString).wav"
        return FileManager.default.createFile(atPath: path, contents: wav + pcm, attributes: [.posixPermissions: 0o600]) ? path : nil
    }
}

final class Deepfall: NSObject, NSApplicationDelegate {
    let panel = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    let glass = NSVisualEffectView()
    let tray = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    let blue = NSColor(srgbRed: 0.28, green: 0.87, blue: 1, alpha: 1)
    let title = NSButton(), gear = NSButton(), hide = NSButton(), stop = NSButton(), change = NSButton()
    let send = NSButton(), mic = NSButton()
    let input = Entry(), caption = NSTextView()
    let box = NSScrollView(), transcript = NSScrollView()
    var phase = "ready", detail = "", reply = "", shortcut = ""
    var blocked = [[String: String]]()
    var hidden = false, showReply = false, error = false, finished = false
    var animations: Bool?
    var timer: Timer?, flash: Timer?
    var previous: NSRunningApplication?
    var front: NSRunningApplication?
    var hotkey: EventHotKeyRef?
    var handler: EventHandlerRef?
    var combo: (key: UInt32, mods: UInt32)?
    var recorder: Any?, recordFrom: NSRunningApplication?
    var notice = "", hint: Timer?
    // Speech: offered by the host; one recording or one transcription at a time.
    var speech = false, holding = false, transcribing = false
    var voice: Voice?, hold: Timer?, escapes = [EventHotKeyRef]()
    // The wake shortcut presets; the first that registers is the default.
    let presets: [(key: UInt32, mods: UInt32, label: String)] = [
        (UInt32(kVK_Space), UInt32(optionKey), "⌥ 空格"), (UInt32(kVK_Space), UInt32(optionKey | controlKey), "⌃⌥ 空格"),
        (UInt32(kVK_Space), UInt32(cmdKey | shiftKey), "⌘⇧ 空格"), (UInt32(kVK_Space), UInt32(controlKey | cmdKey), "⌃⌘ 空格"),
        (UInt32(kVK_ANSI_D), UInt32(optionKey), "⌥ D")]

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
        button(mic, "mic", "说话：点一下开始，再点一下发送；也可以按住唤醒快捷键说话", #selector(toggleVoice), blue)
        mic.symbolConfiguration = .init(pointSize: 17, weight: .medium)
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
        // A second open of Deepfall.app, from Finder or Spotlight, asks this panel for the input box.
        DistributedNotificationCenter.default().addObserver(forName: .init("app.deepfall.show"), object: nil, queue: .main) { [weak self] _ in self?.edit() }
        NotificationCenter.default.addObserver(forName: NSWindow.didResignKeyNotification, object: panel, queue: .main) { [weak self] _ in
            if self?.recorder != nil { self?.endRecording(nil) }
        }
        render()
        emit("ready")
        // Load both text models of `scan` off the main thread; a first load can take seconds.
        DispatchQueue.global(qos: .utility).async { for l in [screenLanguages, labelLanguages] { _ = recognize(emptyImage(), languages: l) } }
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
        var events = [kEventHotKeyPressed, kEventHotKeyReleased].map { EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32($0)) }
        let status = InstallEventHandler(GetApplicationEventTarget(), { _, event, data in
            guard let event, let data else { return OSStatus(eventNotHandledErr) }
            var id = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                              nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
            guard id.signature == 0x44464C4C else { return OSStatus(eventNotHandledErr) }
            let controller = Unmanaged<Deepfall>.fromOpaque(data).takeUnretainedValue()
            let down = GetEventKind(event) == UInt32(kEventHotKeyPressed), wake = id.id == 1
            DispatchQueue.main.async { if wake { controller.hotkey(down) } else if down { controller.cancelVoice() } }
            return noErr
        }, 2, &events, Unmanaged.passUnretained(self).toOpaque(), &handler)
        guard status == noErr else { return }
        // The user's own choice first; without one, ⌥ 空格 then ⌃⌥ 空格.
        let saved = UserDefaults.standard
        if let key = saved.object(forKey: "hotkey.keyCode") as? Int, let mods = saved.object(forKey: "hotkey.modifiers") as? Int,
           bind(UInt32(key), UInt32(mods), saved.string(forKey: "hotkey.label") ?? "") { return }
        for preset in presets.prefix(2) where bind(preset.key, preset.mods, preset.label) { break }
    }

    // Register the new combination before letting go of the old one, so a
    // combination another app holds leaves the current shortcut in place.
    func bind(_ key: UInt32, _ mods: UInt32, _ label: String) -> Bool {
        if let combo, combo.key == key, combo.mods == mods { return true }
        var ref: EventHotKeyRef?
        guard RegisterEventHotKey(key, mods, EventHotKeyID(signature: 0x44464C4C, id: 1),
                                  GetApplicationEventTarget(), 0, &ref) == noErr, let ref else { return false }
        if let hotkey { UnregisterEventHotKey(hotkey) }
        hotkey = ref
        combo = (key, mods)
        shortcut = label
        tray.button?.toolTip = "Deepfall  " + shortcut
        return true
    }

    func useHotkey(_ key: UInt32, _ mods: UInt32, _ label: String, save: Bool) {
        guard handler != nil else { return }
        if bind(key, mods, label) {
            let saved = UserDefaults.standard
            if save {
                saved.set(Int(key), forKey: "hotkey.keyCode")
                saved.set(Int(mods), forKey: "hotkey.modifiers")
                saved.set(label, forKey: "hotkey.label")
            } else { for k in ["hotkey.keyCode", "hotkey.modifiers", "hotkey.label"] { saved.removeObject(forKey: k) } }
            say("唤醒快捷键已改为 " + shortcut)
        } else { say("这个组合已被其他应用占用，已保留原快捷键") }
    }

    // A short line in the bar in place of the status; 0 seconds keeps it until cleared.
    func say(_ text: String, seconds: Double = 3) {
        hint?.invalidate()
        notice = text
        hidden = false
        if seconds > 0 {
            hint = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in self?.notice = ""; self?.render() }
        }
        render()
    }

    func hotkeyMenu() -> NSMenuItem {
        let root = NSMenuItem(title: "唤醒快捷键", action: nil, keyEquivalent: "")
        let sub = NSMenu()
        var known = false
        for (i, preset) in presets.enumerated() {
            let row = sub.addItem(withTitle: preset.label + (i == 0 ? "（默认）" : ""), action: #selector(pickHotkey(_:)), keyEquivalent: "")
            row.target = self
            row.representedObject = i
            if let combo, combo.key == preset.key, combo.mods == preset.mods { row.state = .on; known = true }
        }
        if !known, combo != nil {
            let row = sub.addItem(withTitle: shortcut, action: nil, keyEquivalent: "")
            row.state = .on
            row.isEnabled = false
        }
        sub.addItem(.separator())
        for (title, action) in [("录制新快捷键…", #selector(recordHotkey)), ("恢复默认（⌥ 空格）", #selector(resetHotkey))] {
            sub.addItem(withTitle: title, action: action, keyEquivalent: "").target = self
        }
        root.submenu = sub
        root.isEnabled = handler != nil
        return root
    }
    @objc func pickHotkey(_ sender: NSMenuItem) {
        guard let i = sender.representedObject as? Int else { return }
        useHotkey(presets[i].key, presets[i].mods, presets[i].label, save: true)
    }
    @objc func resetHotkey() { useHotkey(presets[0].key, presets[0].mods, presets[0].label, save: false) }

    // The next key press with at least one of ⌘ ⌃ ⌥ becomes the shortcut; Esc cancels.
    @objc func recordHotkey() {
        guard recorder == nil, handler != nil else { return }
        if panel.editing { finishEditing() }
        recordFrom = NSWorkspace.shared.frontmostApplication
        say("请按下新的快捷键（需含 ⌘ ⌃ ⌥ 之一，Esc 取消）", seconds: 0)
        panel.recording = true
        NSApp.activate()
        panel.makeKeyAndOrderFront(nil)
        recorder = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in
            guard let self else { return e }
            if Int(e.keyCode) == kVK_Escape { self.endRecording(nil); return nil }
            let flags = e.modifierFlags.intersection(.deviceIndependentFlagsMask)
            guard !flags.isDisjoint(with: [.command, .control, .option]) else { NSSound.beep(); return nil }
            var mods = 0, marks = ""
            for (flag, carbon, mark) in [(NSEvent.ModifierFlags.control, controlKey, "⌃"), (.option, optionKey, "⌥"),
                                         (.shift, shiftKey, "⇧"), (.command, cmdKey, "⌘")] where flags.contains(flag) {
                mods |= carbon
                marks += mark
            }
            let typed = (e.charactersIgnoringModifiers ?? "").uppercased()
            let key = Int(e.keyCode) == kVK_Space ? "空格"
                : !typed.isEmpty && typed.unicodeScalars.allSatisfy({ $0.value > 32 && !(0xF700...0xF8FF).contains($0.value) }) ? typed
                : "键 \(e.keyCode)"
            self.endRecording((UInt32(e.keyCode), UInt32(mods), marks + " " + key))
            return nil
        }
    }
    func endRecording(_ picked: (key: UInt32, mods: UInt32, label: String)?) {
        guard let recorder else { return }
        NSEvent.removeMonitor(recorder)
        self.recorder = nil
        panel.recording = false
        if NSApp.isActive, let recordFrom, recordFrom.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            recordFrom.activate(options: [])
        }
        recordFrom = nil
        if let picked { useHotkey(picked.key, picked.mods, picked.label, save: true) }
        else { say("已取消，快捷键仍是 " + shortcut) }
    }

    // A short press opens the input box; held past 0.35 s it records until released.
    func hotkey(_ down: Bool) {
        if down {
            guard hold == nil, !holding else { return }
            if voice != nil { holding = true; finishVoice(); return }
            guard speech, recorder == nil, !transcribing else { edit(); return }
            hold = Timer.scheduledTimer(withTimeInterval: 0.35, repeats: false) { [weak self] _ in
                self?.hold = nil
                self?.holding = true
                self?.startVoice()
            }
        } else if let hold {
            hold.invalidate()
            self.hold = nil
            edit()
        } else if holding {
            holding = false
            finishVoice()
        }
    }
    @objc func toggleVoice() {
        if voice != nil { finishVoice() } else if !transcribing { startVoice() }
    }
    // Records only with the grant in place; the first use asks once and records next time.
    func startVoice() {
        let denied = "请到系统设置 → 隐私与安全性 → 麦克风 中允许 Deepfall"
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: break
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .audio) { ok in
                DispatchQueue.main.async { self.say(ok ? "已允许使用麦克风，请再说一次" : denied, seconds: 6) }
            }
            return
        default: say(denied, seconds: 6); return
        }
        let voice = Voice()
        do { try voice.start { [weak self] in self?.finishVoice() } } catch { say("没有找到可用的麦克风"); return }
        self.voice = voice
        // Esc, alone or with the shortcut still held, cancels anywhere while this lasts.
        for mods in Set([0, combo?.mods ?? 0]) {
            var ref: EventHotKeyRef?
            if RegisterEventHotKey(UInt32(kVK_Escape), mods, EventHotKeyID(signature: 0x44464C4C, id: 2),
                                   GetApplicationEventTarget(), 0, &ref) == noErr, let ref { escapes.append(ref) }
        }
        say("正在听… " + (holding ? "松开发送" : "再点麦克风发送") + "，Esc 取消", seconds: 0)
    }
    func finishVoice() {
        guard let voice else { return }
        self.voice = nil
        guard let path = voice.stop() else { releaseEscape(); say("没有录到声音，请再说一次"); return }
        if panel.editing { finishEditing(submitted: true) }
        transcribing = true
        say("识别中…", seconds: 0)
        context()
        emit("voice", text: path)
    }
    func cancelVoice() {
        if let voice { self.voice = nil; _ = voice.stop(discard: true) }
        else if transcribing { transcribing = false; emit("voiceCancel") }
        else { return }
        holding = false
        releaseEscape()
        say("已取消，没有发送")
    }
    func releaseEscape() {
        for ref in escapes { UnregisterEventHotKey(ref) }
        escapes = []
    }

    func applicationWillTerminate(_ notification: Notification) {
        _ = voice?.stop(discard: true)
        releaseEscape()
        if let hotkey { UnregisterEventHotKey(hotkey) }
        if let handler { RemoveEventHandler(handler) }
        NSStatusBar.system.removeStatusItem(tray)
    }

    func applicationDidChangeScreenParameters(_ notification: Notification) { render() }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        edit()
        return false
    }

    @objc func edit() {
        guard recorder == nil else { return }
        hidden = false
        if !panel.editing {
            if phase == "active" { emit("pause") }
            previous = NSWorkspace.shared.frontmostApplication
            panel.editing = true
            // Lets the plugin warm its session while the user types.
            emit("shown")
        }
        render()
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(input)
    }

    func finishEditing(submitted: Bool = false) {
        guard panel.editing else { return }
        if !submitted { emit("hidden") }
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
        finishEditing(submitted: true)
        render()
        context()
        emit("submit", text: text)
    }

    @objc func stopNow() {
        cancelVoice()
        emit("stop")
    }
    @objc func collapse() {
        if panel.editing { finishEditing() }
        else if showReply { showReply = false }
        else { hidden = true }
        render()
    }
    func copyReply() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(reply, forType: .string)
    }
    func closeReply() { showReply = false; render() }
    @objc func menu(_ sender: NSButton) {
        let menu = NSMenu()
        func item(_ label: String, _ action: String) -> NSMenuItem {
            let row = menu.addItem(withTitle: label, action: #selector(choose(_:)), keyEquivalent: "")
            row.representedObject = action
            row.target = self
            return row
        }
        _ = item("输入指令   " + shortcut, "edit")
        menu.addItem(hotkeyMenu())
        if !reply.isEmpty { _ = item("查看最近回复", "reply"); _ = item("复制最近回复", "copy") }
        if phase == "paused" { _ = item("继续会话", "resume") }
        if phase == "active" { _ = item("停止当前任务", "stop") }
        menu.addItem(.separator())
        menu.addItem(blockMenu())
        // DSH's own pointer setting, switched live by the host; off is the fast static pointer.
        if let animations { item("光标飞行动画", animations ? "animations-off" : "animations-on").state = animations ? .on : .off }
        _ = item("检查系统授权", "permissions")
        _ = item("隐藏悬浮窗", "hide")
        menu.addItem(.separator())
        _ = item("结束对话", "disable")
        _ = item("退出 Deepfall", "quit")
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
        case "copy": copyReply()
        case "hide": finishEditing(); hidden = true; render()
        case "disable": finishEditing(); input.string = ""; showReply = false; render(); emit(action)
        // The host sees its pipe close and exits with the panel.
        case "quit": NSApp.terminate(nil)
        default: emit(action)
        }
    }

    func receive(_ line: String) {
        guard let data = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
              var type = data["type"] as? String else { return }
        let text = data["text"] as? String ?? ""
        // What was heard shows in the bar and goes on as a typed instruction; a failure shows as an error.
        if type == "voice" {
            guard transcribing else { return }
            transcribing = false
            releaseEscape()
            if data["error"] as? Bool != true { say("已听清：" + text); return }
            notice = ""
            type = "error"
        }
        switch type {
        case "status":
            phase = data["phase"] as? String ?? phase
            detail = data["detail"] as? String ?? ""
            if phase != "ready" { finished = false }
        case "reply", "error":
            timer?.invalidate()
            error = type == "error"
            if error && detail == "连接 DeepSeek Flash…" { phase = "off" }
            reply = text
            showReply = !reply.isEmpty
            finished = false
            if showReply {
                timer = Timer.scheduledTimer(withTimeInterval: 24, repeats: false) { [weak self] _ in
                    self?.closeReply()
                }
            }
        case "done":
            // A plain operation whose result is in the window: no bubble, the bar says so for two seconds.
            timer?.invalidate()
            flash?.invalidate()
            error = false
            reply = "已完成"
            showReply = false
            finished = true
            flash = Timer.scheduledTimer(withTimeInterval: 2, repeats: false) { [weak self] _ in
                self?.finished = false
                self?.render()
            }
        case "animations": animations = data["on"] as? Bool; return
        case "speech": speech = data["on"] as? Bool ?? false; render(); return
        case "blocklist":
            blocked = (data["apps"] as? [[String: Any]] ?? []).map { app in
                var row = ["name": app["name"] as? String ?? ""]
                row["id"] = app["id"] as? String
                return row
            }
            return
        case "quit": NSApp.terminate(nil); return
        case "scan":
            // The resident helper's warm text models, off the main thread; the
            // answer goes back through the same pipe, written on the main thread.
            let id = data["id"] as? String, path = data["path"] as? String ?? ""
            DispatchQueue.global(qos: .userInitiated).async {
                let text = scan(path)
                DispatchQueue.main.async { self.emit(text == nil ? "scanError" : "scanResult", text: text, id: id) }
            }
            return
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
        let width: CGFloat = editing || showText || !notice.isEmpty ? 486 : (running ? 352 : 274)
        let maxHeight: CGFloat = 154
        let textWidth = width - 40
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
        let label = !notice.isEmpty ? notice : editing ? "输入指令" : finished ? "已完成" : (status[phase] ?? "已就绪")
        let tint: NSColor = phase == "blocked" ? .systemOrange : blue
        let symbol = finished ? "checkmark.circle.fill" : (["active": "waveform", "paused": "pause.circle.fill",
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
        title.frame = NSRect(x: 15, y: y, width: width - (running || transcribing ? 196 : 88), height: 28)
        gear.frame = NSRect(x: width - 64, y: y, width: 28, height: 28)
        hide.frame = NSRect(x: width - 36, y: y, width: 28, height: 28)
        change.isHidden = !running || editing
        stop.isHidden = !running && !transcribing
        change.frame = NSRect(x: width - 174, y: y + 1, width: 48, height: 26)
        stop.frame = NSRect(x: width - 120, y: y + 1, width: 48, height: 26)
        box.isHidden = !editing
        send.isHidden = !editing
        mic.isHidden = !editing || !speech
        mic.image = NSImage(systemSymbolName: voice == nil ? "mic" : "mic.fill", accessibilityDescription: voice == nil ? "说话" : "发送录音")
        mic.contentTintColor = voice == nil ? blue : .systemRed
        if editing {
            mic.frame = NSRect(x: width - 80, y: extra + 19, width: 32, height: 35)
            box.frame = NSRect(x: 10, y: extra + 9, width: width - (speech ? 93 : 61), height: 55)
            input.minSize = box.contentSize
            input.setFrameSize(NSSize(width: box.contentSize.width, height: max(input.frame.height, box.contentSize.height)))
            send.frame = NSRect(x: width - 46, y: extra + 19, width: 36, height: 35)
        }
        transcript.isHidden = !showText
        if showText {
            transcript.frame = NSRect(x: 10, y: footer, width: textWidth + 20, height: captionHeight)
            caption.minSize = transcript.contentSize
            caption.setFrameSize(NSSize(width: transcript.contentSize.width, height: max(contentHeight, captionHeight)))
            if changed {
                caption.scroll(NSPoint(x: 0, y: max(0, contentHeight - captionHeight)))
            }
        }
        if !panel.isVisible { panel.orderFrontRegardless() }
    }
}

// Offline screenshot scan: `scan <image>` prints at most 40 targets in this
// image's own pixel coordinates (top-left origin), the space a click on the
// latest screenshot uses: recognized text lines, and solid blocks that stand
// out from the dominant background, whose inner labels are read in one batched
// pass. Nothing is assumed about the app, colours, shapes, label sets or order.
// Screen text is read Chinese-first; isolated labels on the strip English-first.
let screenLanguages = ["zh-Hans", "en-US"], labelLanguages = ["en-US", "zh-Hans"]
func recognize(_ image: CGImage, languages: [String]) -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.recognitionLanguages = languages
    try? VNImageRequestHandler(cgImage: image).perform([request])
    return request.results ?? []
}

func emptyImage() -> CGImage {
    let c = CGContext(data: nil, width: 64, height: 32, bitsPerComponent: 8, bytesPerRow: 0,
                      space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    c.setFillColor(gray: 1, alpha: 1)
    c.fill(CGRect(x: 0, y: 0, width: 64, height: 32))
    return c.makeImage()!
}

struct Target {
    var text: String, x0: Int, y0: Int, x1: Int, y1: Int, rank: Double
    var id: Int32 = 0, color = [0, 0, 0]
    var x: Int { (x0 + x1) / 2 }
    var y: Int { (y0 + y1) / 2 }
    var w: Int { x1 - x0 + 1 }
    var h: Int { y1 - y0 + 1 }
    func has(_ x: Int, _ y: Int, _ pad: Int = 0) -> Bool { x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad }
}

func scan(_ path: String) -> String? {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
    let w = image.width, h = image.height, W = Double(w), H = Double(h)
    // Layer 1: text lines, read while the pixel pass below looks for blocks.
    var texts: [Target] = []
    let reading = DispatchGroup()
    DispatchQueue.global(qos: .userInitiated).async(group: reading) {
        for o in recognize(image, languages: screenLanguages) {
            guard let c = o.topCandidates(1).first, c.confidence >= 0.5 else { continue }
            let b = o.boundingBox
            texts.append(Target(text: c.string, x0: Int(b.minX * W), y0: Int((1 - b.maxY) * H),
                                x1: Int(b.maxX * W), y1: Int((1 - b.minY) * H), rank: b.height * H))
        }
    }
    var buffer = [UInt8](repeating: 0, count: w * h * 4)
    buffer.withUnsafeMutableBytes {
        CGContext(data: $0.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                  space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)?
            .draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    }
    let px = buffer
    func lum(_ p: Int) -> Int { (Int(px[p * 4]) * 3 + Int(px[p * 4 + 1]) * 6 + Int(px[p * 4 + 2])) / 10 }
    // Layer 2: the dominant colour of a sparse grid is the background.
    var hist = [Int](repeating: 0, count: 4096)
    for y in stride(from: 0, to: h, by: 3) {
        for x in stride(from: 0, to: w, by: 3) {
            let p = (y * w + x) * 4
            hist[Int(px[p] >> 4) << 8 | Int(px[p + 1] >> 4) << 4 | Int(px[p + 2] >> 4)] += 1
        }
    }
    let mode = hist.indices.max { hist[$0] < hist[$1] }!
    let bg = [mode >> 8, mode >> 4 & 15, mode & 15].map { $0 * 16 + 8 }
    func distance(_ a: [Int], _ b: [Int]) -> Int { abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2]) }
    func far(_ q: Int) -> Bool {
        abs(Int(px[q * 4]) - bg[0]) + abs(Int(px[q * 4 + 1]) - bg[1]) + abs(Int(px[q * 4 + 2]) - bg[2]) > 60
    }
    // Solid 4-connected blocks of a clickable size.
    var label = [Int32](repeating: 0, count: w * h), stack: [Int] = [], id: Int32 = 0
    var blocks: [Target] = []
    for s in 0..<(w * h) where label[s] == 0 && far(s) {
        id += 1
        label[s] = id
        stack.append(s)
        var x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, r = 0, g = 0, b = 0
        while let q = stack.popLast() {
            let x = q % w, y = q / w
            x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y)
            n += 1; r += Int(px[q * 4]); g += Int(px[q * 4 + 1]); b += Int(px[q * 4 + 2])
            if x > 0, label[q - 1] == 0, far(q - 1) { label[q - 1] = id; stack.append(q - 1) }
            if x < w - 1, label[q + 1] == 0, far(q + 1) { label[q + 1] = id; stack.append(q + 1) }
            if y > 0, label[q - w] == 0, far(q - w) { label[q - w] = id; stack.append(q - w) }
            if y < h - 1, label[q + w] == 0, far(q + w) { label[q + w] = id; stack.append(q + w) }
        }
        let bw = x1 - x0 + 1, bh = y1 - y0 + 1, short = min(bw, bh)
        guard (12...200).contains(short), max(bw, bh) <= 15 * short, n * 100 >= 45 * bw * bh else { continue }
        blocks.append(Target(text: "", x0: x0, y0: y0, x1: x1, y1: y1, rank: 0, id: id, color: [r / n, g / n, b / n]))
    }
    reading.wait()
    // A block inside a text line is a glyph; one or two lines inside a block
    // label it; a block holding more lines or several blocks is a container.
    blocks.removeAll { b in texts.contains { $0.has(b.x, b.y, 2) && b.h * 2 <= $0.h * 3 } }
    var used = Set<Int>()
    blocks = blocks.filter { b in !blocks.contains { $0.id != b.id && $0.w * $0.h > b.w * b.h && $0.has(b.x, b.y) } }
    blocks = blocks.compactMap { b in
        var b = b
        let inner = texts.indices.filter { b.has(texts[$0].x, texts[$0].y) }
        if inner.count > 2 { return nil }
        used.formUnion(inner)
        b.text = inner.map { texts[$0].text }.joined(separator: " ")
        return b
    }
    texts = texts.indices.filter { !used.contains($0) }.map { texts[$0] }
    var notes: [String] = []
    if blocks.count > 60 {
        notes.append("画面色块过多（\(blocks.count) 个），只列文字。")
        blocks = []
    }
    // Similar colour and size form a group of like targets. The most distinct
    // groups come first, then a few distinct single blocks, at most 24 in all.
    var groups: [[Int]] = []
    for i in blocks.indices {
        let s = min(blocks[i].w, blocks[i].h)
        if let g = groups.firstIndex(where: { let o = blocks[$0[0]], t = min(o.w, o.h)
            return distance(o.color, blocks[i].color) < 48 && max(s, t) <= 3 * min(s, t) }) {
            groups[g].append(i)
        } else { groups.append([i]) }
    }
    let salience = { (i: Int) in Double(distance(blocks[i].color, bg)) * Double(blocks[i].w * blocks[i].h).squareRoot() }
    var budget = 24
    let weight = { (g: [Int]) in g.reduce(0) { $0 + salience($1) } }
    let sets = (groups.filter { $0.count > 1 }.sorted { weight($0) > weight($1) }
                + groups.filter { $0.count == 1 }.sorted { salience($0[0]) > salience($1[0]) }.prefix(6))
        .map { g -> [Int] in
            let t = Array(g.sorted { (blocks[$0].y, blocks[$0].x) < (blocks[$1].y, blocks[$1].x) }.prefix(budget))
            budget -= t.count
            return t
        }.filter { !$0.isEmpty }
    // Unread labels: the pixels with the largest contrast to each block's own
    // colour (dark on light or light on dark), scaled to one height, prefixed
    // and stacked into a single strip for one recognition call.
    let blank = sets.flatMap { $0 }.filter { blocks[$0].text.isEmpty }
    let rowH = 96, glyphH = 40, glyphX = 96, stripW = 96 + 9 * glyphH, stripH = rowH * blank.count
    var strip = [UInt8](repeating: 255, count: stripW * max(stripH, 1)), inked = [Bool](repeating: false, count: blank.count)
    for (k, i) in blank.enumerated() {
        let b = blocks[i], base = (b.color[0] * 3 + b.color[1] * 6 + b.color[2]) / 10
        // Row spans keep the corners outside a round or irregular block out.
        let spans = (b.y0...b.y1).map { y -> (Int, Int) in
            let xs = (b.x0...b.x1).filter { label[y * w + $0] == b.id }
            return (xs.first ?? 1, xs.last ?? 0)
        }
        // A margin of a fifth of the short side leaves the block's own outline out.
        let m = max(2, min(b.w, b.h) / 5)
        func contrast(_ x: Int, _ y: Int) -> Int {
            let (a, z) = spans[y - b.y0]
            return x >= a + m && x <= z - m && y >= b.y0 + m && y <= b.y1 - m ? abs(lum(y * w + x) - base) : 0
        }
        var top = 0
        for y in b.y0...b.y1 { for x in b.x0...b.x1 { top = max(top, contrast(x, y)) } }
        guard top >= 60 else { continue }
        var gx0 = w, gy0 = h, gx1 = -1, gy1 = -1
        for y in b.y0...b.y1 { for x in b.x0...b.x1 where contrast(x, y) > top / 2 {
            gx0 = min(gx0, x); gx1 = max(gx1, x); gy0 = min(gy0, y); gy1 = max(gy1, y)
        } }
        // A label is a small mark inside the block; ink across most of it is an icon or picture.
        guard gy1 - gy0 >= 4, (gx1 - gx0 + 1) * (gy1 - gy0 + 1) * 10 <= (b.w - 2 * m) * (b.h - 2 * m) * 7 else { continue }
        let s = min(Double(glyphH) / Double(gy1 - gy0 + 1), Double(7 * glyphH) / Double(gx1 - gx0 + 1))
        let oy = k * rowH + (rowH - glyphH) / 2
        inked[k] = true
        for yy in 0..<Int(Double(gy1 - gy0 + 1) * s) {
            for xx in 0..<Int(Double(gx1 - gx0 + 1) * s) where contrast(gx0 + Int(Double(xx) / s), gy0 + Int(Double(yy) / s)) > top / 2 {
                strip[(oy + yy) * stripW + glyphX + xx] = 0
            }
        }
    }
    let picture: CGImage? = !inked.contains(true) ? nil : strip.withUnsafeMutableBytes { raw in
        guard let c = CGContext(data: raw.baseAddress, width: stripW, height: stripH, bitsPerComponent: 8, bytesPerRow: stripW,
                                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return nil }
        let font = CTFontCreateWithName("Menlo-Regular" as CFString, 34, nil)
        // A fixed "#07 " prefix keeps a lone character inside a line of text.
        for k in blank.indices where inked[k] {
            c.textPosition = CGPoint(x: 12, y: stripH - k * rowH - rowH / 2 - 12)
            CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: String(format: "#%02d", k + 1), attributes: [
                NSAttributedString.Key(kCTFontAttributeName as String): font,
                NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: 0, alpha: 1)])), c)
        }
        return c.makeImage()
    }
    for o in picture.map({ recognize($0, languages: labelLanguages) }) ?? [] {
        guard let c = o.topCandidates(1).first, c.confidence >= 0.5 else { continue }
        let k = Int((1 - o.boundingBox.midY) * Double(stripH)) / rowH
        guard blank.indices.contains(k) else { continue }
        // Drop our own leading prefix token; never reinterpret what follows.
        var parts = c.string.split(separator: " ")
        if parts.first?.hasPrefix("#") == true { parts.removeFirst() }
        let text = parts.joined(separator: " ")
        if text.unicodeScalars.contains(where: CharacterSet.alphanumerics.contains) { blocks[blank[k]].text = text }
    }
    func colour(_ c: [Int]) -> String {
        let hi = c.max()!, lo = c.min()!
        if hi - lo < 40 { return hi > 200 ? "白" : hi < 60 ? "黑" : "灰" }
        let d = Double(hi - lo), r = Double(c[0]), g = Double(c[1]), b = Double(c[2])
        var hue = hi == c[0] ? (g - b) / d : hi == c[1] ? 2 + (b - r) / d : 4 + (r - g) / d
        hue = (hue * 60 + 360).truncatingRemainder(dividingBy: 360)
        return [(15, "红"), (45, "橙"), (70, "黄"), (170, "绿"), (200, "青"), (260, "蓝"), (320, "紫"), (360, "红")].first { hue < Double($0.0) }!.1
    }
    func clip(_ s: String) -> String { s.count > 40 ? String(s.prefix(39)) + "…" : s }
    func at(_ i: Int) -> String { "(\(blocks[i].x),\(blocks[i].y))" }
    // Best-read groups first. A group whose labels were mostly unreadable keeps
    // only its line labels; its unread members share one line of positions.
    var lines: [String] = []
    let named = { (g: [Int]) in g.filter { !blocks[$0].text.isEmpty }.count }
    for (n, g) in sets.sorted(by: { named($0) * $1.count > named($1) * $0.count }).enumerated() {
        let tag = g.count > 1 ? String(UnicodeScalar(UInt8(65 + n % 26))) : ""
        let read = g.filter { !blocks[$0].text.isEmpty && (named(g) * 2 >= g.count || !blank.contains($0)) }
        let rest = g.filter { !read.contains($0) }
        lines += read.map { "色块\(tag)「\(clip(blocks[$0].text))」 \(at($0))" }
        if let f = rest.first {
            lines.append("色块\(tag)（未识出字，\(colour(blocks[f].color)) 约\(blocks[f].w)×\(blocks[f].h)）"
                         + (rest.count > 1 ? "共 \(rest.count) 个：" : "") + rest.map(at).joined(separator: " "))
        }
    }
    var room = 2400 - lines.reduce(0) { $0 + $1.count + 5 }, picked: [Target] = [], rest = 0
    for t in texts.sorted(by: { $0.rank > $1.rank }) {
        let n = clip(t.text).count + 22
        if lines.count + picked.count < 38, n <= room { picked.append(t); room -= n } else { rest += 1 }
    }
    lines += picked.sorted { ($0.y0 / 8, $0.x) < ($1.y0 / 8, $1.x) }.map { "文字「\(clip($0.text))」 (\($0.x),\($0.y))" }
    if rest > 0 { notes.append("另有 \(rest) 条文字未列出。") }
    let out = lines.enumerated().map { "\($0.offset + 1). \($0.element)" } + notes
    return out.joined(separator: "\n")
}

// `wav <audio file>` runs a file through the recorder's own conversion and WAV
// writer and prints the temp path: an offline check that needs no microphone.
if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "wav" {
    guard let file = try? AVAudioFile(forReading: URL(fileURLWithPath: CommandLine.arguments[2])),
          let converter = AVAudioConverter(from: file.processingFormat, to: Voice.format),
          let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 4096) else { exit(2) }
    converter.downmix = true
    var pcm = Data()
    while (try? file.read(into: buffer)) != nil, buffer.frameLength > 0 { pcm.append(Voice.convert(buffer, converter)) }
    guard let path = Voice.write(pcm.prefix(Voice.limit)) else { exit(2) }
    print(path)
    exit(0)
}

if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "scan" {
    guard let text = scan(CommandLine.arguments[2]) else { exit(2) }
    print(text)
    exit(0)
}

// Started by the host, the panel's standard input is its pipe (a socket pair
// from Node, or a FIFO). Opened as Deepfall.app from Finder or Spotlight, it
// only wakes the running panel, or starts the host's login item, and leaves.
var standardInput = stat()
if fstat(0, &standardInput) != 0 || ![S_IFIFO, S_IFSOCK].contains(standardInput.st_mode & S_IFMT) {
    let me = ProcessInfo.processInfo.processIdentifier
    if NSRunningApplication.runningApplications(withBundleIdentifier: "app.deepfall.panel").contains(where: { $0.processIdentifier != me }) {
        DistributedNotificationCenter.default().postNotificationName(.init("app.deepfall.show"), object: nil, userInfo: nil, deliverImmediately: true)
        exit(0)
    }
    let job = Process()
    job.executableURL = URL(fileURLWithPath: "/bin/launchctl")
    job.arguments = ["kickstart", "gui/\(getuid())/app.deepfall.host"]
    job.standardOutput = FileHandle.nullDevice
    job.standardError = FileHandle.nullDevice
    var started = false
    if (try? job.run()) != nil { job.waitUntilExit(); started = job.terminationStatus == 0 }
    if !started {
        NSApplication.shared.setActivationPolicy(.accessory)
        NSApp.activate()
        let alert = NSAlert()
        alert.messageText = "Deepfall 还没有安装好"
        alert.informativeText = "没有找到 Deepfall 的后台服务。请先运行一键安装脚本，或在终端执行 deepfall install。"
        alert.runModal()
        exit(1)
    }
    exit(0)
}

signal(SIGPIPE, SIG_IGN)
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let controller = Deepfall()
app.delegate = controller
app.run()
